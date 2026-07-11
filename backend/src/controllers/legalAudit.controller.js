import { AiJob } from "../models/AiJob.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { appendAiJobLog, completeAiJob, createAiJob, failAiJob } from "../services/aiJob.service.js";
import { extractLegalData } from "../services/aiExtraction.service.js";
import { extractWithConfiguredProvider } from "../services/aiProviderExtraction.service.js";
import { clearDashboardStatsCache } from "../services/dashboardStats.service.js";
import { assertAuditAccess } from "../services/documentAuthorization.service.js";
import { deleteStoredDocumentFile, resolveDocumentPhysicalPath } from "../services/documentFile.service.js";
import { ingestAuditDocuments } from "../services/documentIngestion.service.js";
import { serializeDocument, serializeDocuments } from "../services/documentSerialization.service.js";
import { deleteDocumentProcessingRecords } from "../modules/document-processing/documentProcessingResult.service.js";
import { deleteAuditExtractionRecords, deleteDocumentExtractionRecords } from "../modules/document-extraction/documentExtractionCleanup.service.js";
import { streamLegalReportExcel, streamLegalReportPdf } from "../services/legalReport.service.js";
import { runLegalRuleEngine } from "../services/legalRuleEngine.service.js";
import { extractTextFromFile, OcrAdapterRequiredError } from "../services/ocr.service.js";
import { ApiError } from "../utils/apiError.js";
import {
  auditStatusQueryValues,
  canonicalAuditPayload,
  canonicalAuditPayloads,
  normalizeAuditStatus
} from "../utils/auditStatus.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildSort,
  dateRangeFilter,
  escapeRegex,
  paginatedResponse,
  parsePaginationQuery
} from "../utils/pagination.js";

const mutableLegalAuditFields = [
  "companyName",
  "branch",
  "department",
  "legalAuditType",
  "responsiblePerson",
  "period",
  "remarks",
  "status",
  "riskScore",
  "finalStatus",
  "extractedData",
  "reviewCompleted"
];

const pickLegalAuditFields = (body) =>
  mutableLegalAuditFields.reduce((payload, field) => {
    if (body[field] !== undefined) payload[field] = body[field];
    return payload;
  }, {});

const normalizeLegalAuditUpdatePayload = (payload) => {
  if (payload.status !== undefined) {
    payload.status = normalizeAuditStatus(payload.status);
  }

  if (payload.reviewCompleted === true && payload.status === undefined) {
    payload.status = "Review Completed";
  }

  return payload;
};

const findLegalAuditOrFail = async (auditId) => {
  const audit = await LegalAudit.findOne({ auditId }).populate("createdBy", "name email role");

  if (!audit) {
    throw new ApiError(404, "Legal audit not found");
  }

  return audit;
};

const emptyLegalExtractedData = () => ({
  contractDetails: [],
  clauseReview: [],
  licenseDetails: [],
  complianceDetails: [],
  litigationNotice: []
});

const legalExtractedSectionKeys = Object.keys(emptyLegalExtractedData());

const annotateLegalExtractedDataRows = (extractedData = {}, metadata = {}) =>
  Object.fromEntries(
    legalExtractedSectionKeys.map((sectionKey) => [
      sectionKey,
      Array.isArray(extractedData?.[sectionKey])
        ? extractedData[sectionKey].map((row) => ({
            ...row,
            sourceType: row.sourceType || metadata.sourceType || "OCR",
            sourceDocumentId: row.sourceDocumentId || metadata.sourceDocumentId || "",
            sourcePage: row.sourcePage || metadata.sourcePage || "",
            confidence: row.confidence ?? metadata.confidence ?? ""
          }))
        : []
    ])
  );

const normalizeLegalReviewExtractedData = (extractedData = {}) =>
  Object.fromEntries(
    legalExtractedSectionKeys.map((sectionKey) => [
      sectionKey,
      Array.isArray(extractedData?.[sectionKey])
        ? extractedData[sectionKey].map((row) => ({
            ...row,
            sourceType: row.sourceType || "Manual",
            sourceDocumentId: row.sourceDocumentId || "",
            sourcePage: row.sourcePage || "",
            confidence: row.confidence ?? ""
          }))
        : []
    ])
  );

const mergeExtractedData = (currentData, extractedData) => {
  const merged = {
    ...emptyLegalExtractedData(),
    ...(currentData || {})
  };

  Object.entries(extractedData || {}).forEach(([sectionKey, rows]) => {
    if (Array.isArray(rows) && rows.length > 0) {
      merged[sectionKey] = [...(merged[sectionKey] || []), ...rows];
    }
  });

  return merged;
};

export const createLegalAudit = asyncHandler(async (req, res) => {
  const audit = await LegalAudit.create({
    ...pickLegalAuditFields(req.body),
    createdBy: req.user._id
  });

  clearDashboardStatsCache();

  res.status(201).json({
    success: true,
    audit
  });
});

export const listLegalAudits = asyncHandler(async (req, res) => {
  const { status, finalStatus, legalAuditType, auditType, department, risk, dateFrom, dateTo } = req.query;
  const search = req.query.search || req.query.q;
  const filter = {};
  const andFilters = [];
  const { page, limit, skip } = parsePaginationQuery(req.query);

  if (status) filter.status = { $in: auditStatusQueryValues(status) };
  if (finalStatus) filter.finalStatus = finalStatus;
  if (legalAuditType || auditType) filter.legalAuditType = legalAuditType || auditType;
  if (department) filter.department = new RegExp(escapeRegex(department), "i");
  if (risk) {
    andFilters.push({
      $or: [
        { finalStatus: risk },
        ...(risk === "High" || risk === "High Risk" ? [{ riskScore: { $gte: 70 } }] : [])
      ]
    });
  }
  const createdAt = dateRangeFilter({ dateFrom, dateTo });
  if (createdAt) filter.createdAt = createdAt;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    andFilters.push({ $or: [
      { auditId: pattern },
      { companyName: pattern },
      { branch: pattern },
      { department: pattern },
      { responsiblePerson: pattern },
      { legalAuditType: pattern }
    ] });
  }
  if (andFilters.length) filter.$and = andFilters;

  const sort = buildSort(
    req.query,
    ["createdAt", "updatedAt", "auditId", "companyName", "responsiblePerson", "department", "legalAuditType", "status", "finalStatus", "riskScore"],
    "createdAt"
  );

  const [audits, total] = await Promise.all([
    LegalAudit.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("createdBy", "name email role"),
    LegalAudit.countDocuments(filter)
  ]);

  const data = canonicalAuditPayloads(audits);

  res.json(paginatedResponse({ data, page, limit, total, aliases: { audits: data } }));
});

export const getLegalAuditDetails = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const [documents, findings] = await Promise.all([
    LegalDocument.find({ auditId: audit.auditId }).sort({ createdAt: -1 }),
    LegalFinding.find({ auditId: audit.auditId }).sort({ createdAt: -1 })
  ]);

  res.json({
    success: true,
    audit: canonicalAuditPayload(audit),
    documents: serializeDocuments(documents, "legal"),
    findings
  });
});

export const updateLegalAudit = asyncHandler(async (req, res) => {
  const updatePayload = normalizeLegalAuditUpdatePayload(pickLegalAuditFields(req.body));

  if (req.body.extractedData !== undefined) {
    updatePayload.extractedData = normalizeLegalReviewExtractedData(req.body.extractedData);
  }

  const audit = await LegalAudit.findOneAndUpdate(
    { auditId: req.params.auditId },
    updatePayload,
    { new: true, runValidators: true }
  ).populate("createdBy", "name email role");

  if (!audit) {
    throw new ApiError(404, "Legal audit not found");
  }

  clearDashboardStatsCache();

  res.json({
    success: true,
    audit: canonicalAuditPayload(audit)
  });
});

export const deleteLegalAudit = asyncHandler(async (req, res) => {
  const audit = await LegalAudit.findOne({ auditId: req.params.auditId });

  if (!audit) {
    throw new ApiError(404, "Legal audit not found");
  }

  assertAuditAccess({ user: req.user, audit });

  const documents = await LegalDocument.find({ auditId: audit.auditId });

  await Promise.all(
    documents.map(async (document) => {
      try {
        await deleteStoredDocumentFile(document);
      } catch {
        // File may already be absent; Mongo cleanup should still complete.
      }
    })
  );

  await Promise.all([
    deleteDocumentProcessingRecords({ auditId: audit.auditId }),
    deleteAuditExtractionRecords({ auditId: audit.auditId }),
    LegalDocument.deleteMany({ auditId: audit.auditId }),
    LegalFinding.deleteMany({ auditId: audit.auditId }),
    AiJob.deleteMany({ auditCategory: "Legal", auditId: audit.auditId }),
    LegalAudit.deleteOne({ _id: audit._id })
  ]);

  clearDashboardStatsCache();

  res.json({
    success: true,
    message: "Legal audit deleted successfully"
  });
});

export const uploadLegalDocuments = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const files = req.files || [];

  if (files.length === 0) {
    throw new ApiError(400, "At least one legal document file is required");
  }

  const documents = await ingestAuditDocuments({
    kind: "legal",
    audit,
    files,
    user: req.user,
    documentType: req.body.documentType,
    allowDuplicate: req.query.allowDuplicate ?? req.body.allowDuplicate
  });

  if (audit.status === "Draft") {
    await LegalAudit.updateOne({ auditId: audit.auditId }, { status: "Documents Uploaded" });
  }

  clearDashboardStatsCache();

  res.status(201).json({
    success: true,
    documents: serializeDocuments(documents, "legal")
  });
});

export const listLegalDocuments = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const documents = await LegalDocument.find({ auditId: req.params.auditId }).sort({ createdAt: -1 });

  res.json({
    success: true,
    documents: serializeDocuments(documents, "legal")
  });
});

export const deleteLegalDocument = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });

  const document = await LegalDocument.findOne({
    _id: req.params.documentId,
    auditId: req.params.auditId
  });

  if (!document) {
    throw new ApiError(404, "Legal document not found");
  }

  try {
    await deleteStoredDocumentFile(document);
  } catch {
    // File may already be absent; removing DB reference is still expected.
  }

  await deleteDocumentProcessingRecords({ documentModel: "LegalDocument", documentId: document._id });
  await deleteDocumentExtractionRecords({ documentModel: "LegalDocument", documentId: document._id });
  await LegalDocument.deleteOne({ _id: document._id });

  clearDashboardStatsCache();

  res.json({
    success: true,
    message: "Legal document deleted successfully"
  });
});

// Legacy synchronous OCR implementation retained only for historical reference.
// It is intentionally not imported by any route; compatibility routes enqueue V2 jobs.
export const runLegalDocumentOcr = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const document = await LegalDocument.findOne({
    _id: req.params.documentId,
    auditId: audit.auditId
  });

  if (!document) {
    throw new ApiError(404, "Legal document not found");
  }

  const job = await createAiJob({
    auditCategory: "Legal",
    auditId: audit.auditId,
    agentName: "OCR Agent",
    logs: [`OCR requested for ${document.fileName}.`, "Loading document through OCR service abstraction."]
  });

  document.ocrStatus = "Processing";
  document.processingStatus = "processing";
  document.processingError = "";
  document.ocrWarnings = [];
  await document.save();

  try {
    const ocrResult = await extractTextFromFile(resolveDocumentPhysicalPath(document));
    const rawText = ocrResult.text;
    const detectedDocumentType = ocrResult.detectedDocumentType;
    await appendAiJobLog(job, `Detected document type: ${detectedDocumentType}.`);
    await appendAiJobLog(job, `OCR provider: ${ocrResult.provider || "Not configured"}. Confidence: ${Math.round((ocrResult.confidence || 0) * 100)}%.`);

    const extractedData = annotateLegalExtractedDataRows(extractLegalData(rawText, detectedDocumentType), {
      sourceType: "OCR",
      sourceDocumentId: document._id,
      confidence: ocrResult.confidence
    });
    const extractedRowCount = Object.values(extractedData).reduce(
      (count, rows) => count + (Array.isArray(rows) ? rows.length : 0),
      0
    );

    document.ocrText = rawText;
    document.ocrStatus = ocrResult.confidence < 0.55 ? "Low Quality" : "Completed";
    document.ocrConfidence = ocrResult.confidence;
    document.ocrProvider = ocrResult.provider;
    document.pageCount = ocrResult.pageCount;
    document.pages = ocrResult.pages;
    document.detectedDocumentType = detectedDocumentType;
    document.contentHash = ocrResult.contentHash;
    document.processingError = "";
    document.processedAt = new Date();
    document.ocrWarnings = ocrResult.warnings || [];
    document.extractedData = extractedData;
    document.status = extractedRowCount > 0 ? "Extracted" : "OCR Completed";
    document.processingStatus = document.ocrStatus === "Low Quality" ? "needs_review" : "completed";
    await document.save();

    const updatedAudit = await LegalAudit.findOneAndUpdate(
      { auditId: audit.auditId },
      {
        extractedData: mergeExtractedData(audit.extractedData, extractedData),
        reviewCompleted: false,
        status: "Extracted"
      },
      { new: true, runValidators: true }
    ).populate("createdBy", "name email role");

    await completeAiJob(
      job,
      `OCR completed, stored ${rawText.length} characters, and auto-filled ${extractedRowCount} structured review row${extractedRowCount === 1 ? "" : "s"}.`
    );

    clearDashboardStatsCache();

    res.json({
      success: true,
      document: serializeDocument(document, "legal"),
      audit: canonicalAuditPayload(updatedAudit),
      rawText,
      detectedDocumentType,
      ocrResult,
      extractedData,
      extractedRowCount
    });
  } catch (error) {
    if (error instanceof OcrAdapterRequiredError) {
      const ocrResult = error.result || {};
      document.ocrStatus = "Failed";
      document.ocrText = "";
      document.ocrConfidence = ocrResult.confidence || 0;
      document.ocrProvider = ocrResult.provider || "OCR Adapter Required";
      document.pageCount = ocrResult.pageCount || 0;
      document.pages = ocrResult.pages || [];
      document.detectedDocumentType = ocrResult.detectedDocumentType || document.documentType || "Legal Document";
      document.contentHash = ocrResult.contentHash || document.contentHash || "";
      document.processingError = error.message;
      document.processedAt = new Date();
      document.ocrWarnings = ocrResult.warnings || [];
      document.status = "OCR Failed";
      document.processingStatus = "failed";
      document.failureCode = "OCR_ADAPTER_REQUIRED";
      document.failureMessage = "OCR adapter required for this document.";
      await document.save();
      await failAiJob(job, error, "OCR adapter required for this legal document.");
      clearDashboardStatsCache();
      throw new ApiError(422, "OCR adapter required. Upload a selectable PDF or configure OCR for scanned/image documents.");
    }

    document.ocrStatus = "Failed";
    document.processingError = "OCR processing failed.";
    document.processedAt = new Date();
    document.status = "OCR Failed";
    document.processingStatus = "failed";
    document.failureCode = "OCR_FAILED";
    document.failureMessage = "OCR processing failed.";
    await document.save();
    await failAiJob(job, error, "OCR failed while processing the legal document.");
    clearDashboardStatsCache();
    throw error;
  }
});

// Deprecated synchronous V1 extraction. No route imports this handler; V2 aliases enqueue DocumentExtractionJob records.
export const runLegalDocumentExtraction = asyncHandler(async (req, res) => {
  const audit = await findLegalAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const document = await LegalDocument.findOne({
    _id: req.params.documentId,
    auditId: audit.auditId
  });

  if (!document) {
    throw new ApiError(404, "Legal document not found");
  }

  if (document.processingStatus === "failed" || document.ocrStatus === "Failed") {
    throw new ApiError(409, "AI extraction cannot run on failed document processing");
  }

  if (["queued", "processing"].includes(document.processingStatus) || ["Queued", "Processing"].includes(document.ocrStatus)) {
    throw new ApiError(409, "AI extraction cannot run while document processing is active");
  }

  if (!document.ocrText?.trim()) {
    throw new ApiError(400, "Run OCR before AI extraction");
  }

  if (document.processingStatus === "needs_review" && req.body?.allowNeedsReview !== true) {
    throw new ApiError(409, "This OCR result requires review. Explicitly allow needs-review extraction to continue.");
  }

  const job = await createAiJob({
    auditCategory: "Legal",
    auditId: audit.auditId,
    agentName: "AI Extraction Agent",
    logs: [`AI extraction requested for ${document.fileName}.`, "Using deterministic mock parser; no AI provider called."]
  });

  document.failureCode = "";
  document.failureMessage = "";
  await document.save();

  try {
    const extractionResult = await extractWithConfiguredProvider({
      category: "Legal",
      ocrText: document.ocrText,
      documentType: document.detectedDocumentType || document.documentType,
      auditType: audit.legalAuditType
    });
    await appendAiJobLog(
      job,
      `AI extraction provider: ${extractionResult.extractionSource || "Unknown"}${extractionResult.modelName ? ` / ${extractionResult.modelName}` : ""}. Confidence: ${Math.round((extractionResult.extractionConfidence || 0) * 100)}%.`
    );
    const extractedData = annotateLegalExtractedDataRows(extractionResult.data, {
      sourceType: extractionResult.extractionSource,
      sourceDocumentId: document._id,
      confidence: extractionResult.extractionConfidence
    });
    const extractedRowCount = Object.values(extractedData).reduce(
      (count, rows) => count + (Array.isArray(rows) ? rows.length : 0),
      0
    );

    document.extractedData = extractedData;
    document.status = "Extracted";
    document.extractionSource = extractionResult.extractionSource;
    document.providerId = extractionResult.providerId;
    document.modelName = extractionResult.modelName;
    document.promptTemplateId = extractionResult.promptTemplateId;
    document.rawAiResponse = extractionResult.rawAiResponse;
    document.extractionConfidence = extractionResult.extractionConfidence;
    document.fieldConfidences = extractionResult.fieldConfidences;
    document.tokenUsage = extractionResult.tokenUsage;
    document.cost = extractionResult.cost;
    document.fallbackReason = extractionResult.fallbackReason;
    document.failureCode = "";
    document.failureMessage = "";
    await document.save();

    const updatedAudit = await LegalAudit.findOneAndUpdate(
      { auditId: audit.auditId },
      {
        extractedData: mergeExtractedData(audit.extractedData, extractedData),
        reviewCompleted: false,
        status: "Extracted"
      },
      { new: true, runValidators: true }
    ).populate("createdBy", "name email role");

    await completeAiJob(
      job,
      `${extractionResult.extractionSource} extraction completed with ${extractedRowCount} structured row${extractedRowCount === 1 ? "" : "s"}.${
        extractionResult.fallbackReason ? ` Fallback reason: ${extractionResult.fallbackReason}` : ""
      }`
    );

    clearDashboardStatsCache();

    res.json({
      success: true,
      document: serializeDocument(document, "legal"),
      audit: canonicalAuditPayload(updatedAudit),
      extractedData,
      extraction: {
        source: extractionResult.extractionSource,
        providerId: extractionResult.providerId,
        modelName: extractionResult.modelName,
        promptTemplateId: extractionResult.promptTemplateId,
        extractionConfidence: extractionResult.extractionConfidence,
        fieldConfidences: extractionResult.fieldConfidences,
        tokenUsage: extractionResult.tokenUsage,
        cost: extractionResult.cost,
        fallbackReason: extractionResult.fallbackReason
      }
    });
  } catch (error) {
    await failAiJob(job, error, "AI extraction failed while processing the legal document.");
    throw error;
  }
});

export const runLegalAuditRules = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Legal",
    auditId: req.params.auditId,
    agentName: "Rule Check Agent",
    logs: ["Legal rule check requested by user.", "Loading legal audit data and active legal rules."]
  });

  try {
    const result = await runLegalRuleEngine(req.params.auditId);
    await appendAiJobLog(job, `Findings generated: ${result.summary?.totalFindings || 0}.`);
    await completeAiJob(
      job,
      `Legal rule check completed with ${result.summary?.totalFindings || 0} finding${result.summary?.totalFindings === 1 ? "" : "s"}.`
    );

    clearDashboardStatsCache();

    res.json({
      success: true,
      message: "Legal audit checks completed successfully",
      ...result
    });
  } catch (error) {
    await failAiJob(job, error, "Legal rule check failed while processing audit rules.");
    throw error;
  }
});

export const downloadLegalReportPdf = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Legal",
    auditId: req.params.auditId,
    agentName: "Report Agent",
    logs: ["PDF report generation requested by user."]
  });

  try {
    await appendAiJobLog(job, "Building legal report payload and rendering PDF.");
    await streamLegalReportPdf(req.params.auditId, res);
    await LegalAudit.updateOne({ auditId: req.params.auditId }, { status: "Report Generated" });
    await completeAiJob(job, "PDF exported successfully.");
    clearDashboardStatsCache();
  } catch (error) {
    await failAiJob(job, error, "PDF report generation failed.");
    throw error;
  }
});

export const exportLegalReportExcel = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Legal",
    auditId: req.params.auditId,
    agentName: "Report Agent",
    logs: ["Excel report export requested by user."]
  });

  try {
    await appendAiJobLog(job, "Building legal report workbook.");
    await streamLegalReportExcel(req.params.auditId, res);
    await LegalAudit.updateOne({ auditId: req.params.auditId }, { status: "Report Generated" });
    await completeAiJob(job, "Excel exported successfully.");
    clearDashboardStatsCache();
  } catch (error) {
    await failAiJob(job, error, "Excel report generation failed.");
    throw error;
  }
});
