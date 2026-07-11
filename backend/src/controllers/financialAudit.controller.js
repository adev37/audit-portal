import { AiJob } from "../models/AiJob.js";
import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import {
  streamFinancialReportExcel,
  streamFinancialReportPdf
} from "../services/financialReport.service.js";
import { runFinancialRuleEngine } from "../services/financialRuleEngine.service.js";
import { appendAiJobLog, completeAiJob, createAiJob, failAiJob } from "../services/aiJob.service.js";
import { extractFinancialData } from "../services/aiExtraction.service.js";
import { extractWithConfiguredProvider } from "../services/aiProviderExtraction.service.js";
import { clearDashboardStatsCache } from "../services/dashboardStats.service.js";
import { assertAuditAccess } from "../services/documentAuthorization.service.js";
import { deleteStoredDocumentFile, resolveDocumentPhysicalPath } from "../services/documentFile.service.js";
import { ingestAuditDocuments } from "../services/documentIngestion.service.js";
import { serializeDocument, serializeDocuments } from "../services/documentSerialization.service.js";
import { deleteDocumentProcessingRecords } from "../modules/document-processing/documentProcessingResult.service.js";
import { deleteAuditExtractionRecords, deleteDocumentExtractionRecords } from "../modules/document-extraction/documentExtractionCleanup.service.js";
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

const mutableAuditFields = [
  "companyName",
  "branch",
  "employeeName",
  "department",
  "claimMonth",
  "auditType",
  "remarks",
  "status",
  "totalClaimedAmount",
  "totalVerifiedAmount",
  "totalObjectionableAmount",
  "riskScore",
  "finalStatus",
  "extractedData",
  "reviewCompleted"
];

const pickAuditFields = (body) =>
  mutableAuditFields.reduce((payload, field) => {
    if (body[field] !== undefined) payload[field] = body[field];
    return payload;
  }, {});

const normalizeAuditUpdatePayload = (payload) => {
  if (payload.status !== undefined) {
    payload.status = normalizeAuditStatus(payload.status);
  }

  if (payload.reviewCompleted === true && payload.status === undefined) {
    payload.status = "Review Completed";
  }

  return payload;
};

const findAuditOrFail = async (auditId) => {
  const audit = await FinancialAudit.findOne({ auditId }).populate("createdBy", "name email role");

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  return audit;
};

const emptyFinancialExtractedData = () => ({
  expenseStatementEntries: [],
  hotelDetails: [],
  fuelDetails: [],
  tollDetails: [],
  invoiceDetails: []
});

const extractedSectionKeys = Object.keys(emptyFinancialExtractedData());

const annotateExtractedDataRows = (extractedData = {}, metadata = {}) =>
  Object.fromEntries(
    extractedSectionKeys.map((sectionKey) => [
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

const normalizeReviewExtractedData = (extractedData = {}) =>
  Object.fromEntries(
    extractedSectionKeys.map((sectionKey) => [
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
    ...emptyFinancialExtractedData(),
    ...(currentData || {})
  };
  const sourceDocumentIds = new Set(
    Object.values(extractedData || {})
      .flatMap((rows) => (Array.isArray(rows) ? rows : []))
      .map((row) => String(row.sourceDocumentId || ""))
      .filter(Boolean)
  );

  if (sourceDocumentIds.size > 0) {
    extractedSectionKeys.forEach((sectionKey) => {
      merged[sectionKey] = (merged[sectionKey] || []).filter(
        (row) => !sourceDocumentIds.has(String(row.sourceDocumentId || ""))
      );
    });
  }

  Object.entries(extractedData || {}).forEach(([sectionKey, rows]) => {
    if (Array.isArray(rows) && rows.length > 0) {
      merged[sectionKey] = [...(merged[sectionKey] || []), ...rows];
    }
  });

  return merged;
};

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const sumBy = (items, key) => items.reduce((total, item) => total + toNumber(item[key]), 0);

const calculateReviewTotals = (extractedData) => {
  const data = {
    ...emptyFinancialExtractedData(),
    ...(extractedData || {})
  };

  const statementClaimed = sumBy(data.expenseStatementEntries, "claimedAmount");
  const detailClaimed =
    sumBy(data.hotelDetails, "claimedAmount") +
    sumBy(data.fuelDetails, "claimedAmount") +
    sumBy(data.tollDetails, "claimedAmount") +
    sumBy(data.invoiceDetails, "claimedAmount");
  const detailVerified =
    sumBy(data.hotelDetails, "verifiedAmount") +
    sumBy(data.tollDetails, "verifiedAmount") +
    sumBy(data.invoiceDetails, "verifiedAmount");

  const totalClaimedAmount = statementClaimed || detailClaimed;
  const totalVerifiedAmount = detailVerified || totalClaimedAmount;

  return {
    totalClaimedAmount,
    totalVerifiedAmount
  };
};

export const createFinancialAudit = asyncHandler(async (req, res) => {
  const audit = await FinancialAudit.create({
    ...pickAuditFields(req.body),
    createdBy: req.user._id
  });

  clearDashboardStatsCache();

  res.status(201).json({
    success: true,
    audit
  });
});

export const listFinancialAudits = asyncHandler(async (req, res) => {
  const { status, finalStatus, auditType, department, risk, dateFrom, dateTo, includeArchived } = req.query;
  const search = req.query.search || req.query.q;
  const { page, limit, skip } = parsePaginationQuery(req.query);
  const filter = includeArchived === "true" ? {} : { archivedAt: null };
  const andFilters = [];

  if (status) filter.status = { $in: auditStatusQueryValues(status) };
  if (finalStatus) filter.finalStatus = finalStatus;
  if (auditType) filter.auditType = auditType;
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
      { employeeName: pattern },
      { branch: pattern },
      { department: pattern },
      { auditType: pattern }
    ] });
  }
  if (andFilters.length) filter.$and = andFilters;

  const sort = buildSort(
    req.query,
    ["createdAt", "updatedAt", "auditId", "companyName", "employeeName", "department", "auditType", "status", "finalStatus", "riskScore"],
    "createdAt"
  );

  const [audits, total] = await Promise.all([
    FinancialAudit.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("createdBy", "name email role"),
    FinancialAudit.countDocuments(filter)
  ]);

  const data = canonicalAuditPayloads(audits);

  res.json(paginatedResponse({ data, page, limit, total, aliases: { audits: data } }));
});

export const getFinancialAuditDetails = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const [documents, findings] = await Promise.all([
    FinancialDocument.find({ auditId: audit.auditId }).sort({ createdAt: -1 }),
    FinancialFinding.find({ auditId: audit.auditId }).sort({ createdAt: -1 }).populate("sourceDocument", "fileName documentType")
  ]);

  res.json({
    success: true,
    audit: canonicalAuditPayload(audit),
    documents: serializeDocuments(documents, "financial"),
    findings
  });
});

export const updateFinancialAudit = asyncHandler(async (req, res) => {
  const updatePayload = normalizeAuditUpdatePayload(pickAuditFields(req.body));

  if (req.body.extractedData !== undefined) {
    updatePayload.extractedData = normalizeReviewExtractedData(req.body.extractedData);
    Object.assign(updatePayload, calculateReviewTotals(updatePayload.extractedData));
  }

  const audit = await FinancialAudit.findOneAndUpdate(
    { auditId: req.params.auditId },
    updatePayload,
    { new: true, runValidators: true }
  ).populate("createdBy", "name email role");

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  clearDashboardStatsCache();

  res.json({
    success: true,
    audit: canonicalAuditPayload(audit)
  });
});

export const deleteFinancialAudit = asyncHandler(async (req, res) => {
  const audit = await FinancialAudit.findOne({ auditId: req.params.auditId });

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  const documents = await FinancialDocument.find({ auditId: audit.auditId });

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
    FinancialDocument.deleteMany({ auditId: audit.auditId }),
    FinancialFinding.deleteMany({ auditId: audit.auditId }),
    AiJob.deleteMany({ auditCategory: "Financial", auditId: audit.auditId }),
    FinancialAudit.deleteOne({ _id: audit._id })
  ]);

  clearDashboardStatsCache();

  res.json({
    success: true,
    message: "Financial audit deleted successfully"
  });
});

export const archiveFinancialAudit = asyncHandler(async (req, res) => {
  const audit = await FinancialAudit.findOneAndUpdate(
    { auditId: req.params.auditId },
    {
      archivedAt: new Date(),
      archivedBy: req.user._id
    },
    { new: true, runValidators: true }
  ).populate("createdBy", "name email role");

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  clearDashboardStatsCache();

  res.json({
    success: true,
    audit: canonicalAuditPayload(audit),
    message: "Financial audit archived successfully"
  });
});

export const uploadFinancialDocuments = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const files = req.files || [];

  if (files.length === 0) {
    throw new ApiError(400, "At least one document file is required");
  }

  const documents = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files,
    user: req.user,
    documentType: req.body.documentType,
    allowDuplicate: req.query.allowDuplicate ?? req.body.allowDuplicate
  });

  if (audit.status === "Draft") {
    await FinancialAudit.updateOne({ auditId: audit.auditId }, { status: "Documents Uploaded" });
  }

  clearDashboardStatsCache();

  res.status(201).json({
    success: true,
    documents: serializeDocuments(documents, "financial")
  });
});

export const listFinancialDocuments = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const documents = await FinancialDocument.find({ auditId: req.params.auditId }).sort({ createdAt: -1 });

  res.json({
    success: true,
    documents: serializeDocuments(documents, "financial")
  });
});

export const deleteFinancialDocument = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });

  const document = await FinancialDocument.findOne({
    _id: req.params.documentId,
    auditId: req.params.auditId
  });

  if (!document) {
    throw new ApiError(404, "Financial document not found");
  }

  try {
    await deleteStoredDocumentFile(document);
  } catch {
    // File may already be absent; removing DB reference is still expected.
  }

  await FinancialFinding.updateMany({ sourceDocument: document._id }, { $unset: { sourceDocument: "" } });
  await deleteDocumentProcessingRecords({ documentModel: "FinancialDocument", documentId: document._id });
  await deleteDocumentExtractionRecords({ documentModel: "FinancialDocument", documentId: document._id });
  await FinancialDocument.deleteOne({ _id: document._id });

  clearDashboardStatsCache();

  res.json({
    success: true,
    message: "Financial document deleted successfully"
  });
});

// Legacy synchronous OCR implementation retained only for historical reference.
// It is intentionally not imported by any route; compatibility routes enqueue V2 jobs.
export const runFinancialDocumentOcr = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const document = await FinancialDocument.findOne({
    _id: req.params.documentId,
    auditId: audit.auditId
  });

  if (!document) {
    throw new ApiError(404, "Financial document not found");
  }

  const job = await createAiJob({
    auditCategory: "Financial",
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

    const extractedData = annotateExtractedDataRows(extractFinancialData(rawText, detectedDocumentType), {
      sourceType: "OCR",
      sourceDocumentId: document._id,
      confidence: ocrResult.confidence
    });
    const extractedRowCount = Object.values(extractedData).reduce(
      (count, rows) => count + (Array.isArray(rows) ? rows.length : 0),
      0
    );
    const mergedExtractedData = mergeExtractedData(audit.extractedData, extractedData);
    const reviewTotals = calculateReviewTotals(mergedExtractedData);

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

    const updatedAudit = await FinancialAudit.findOneAndUpdate(
      { auditId: audit.auditId },
      {
        extractedData: mergedExtractedData,
        reviewCompleted: false,
        status: "Extracted",
        ...reviewTotals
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
      document: serializeDocument(document, "financial"),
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
      document.detectedDocumentType = ocrResult.detectedDocumentType || document.documentType || "Supporting Document";
      document.contentHash = ocrResult.contentHash || document.contentHash || "";
      document.processingError = error.message;
      document.processedAt = new Date();
      document.ocrWarnings = ocrResult.warnings || [];
      document.status = "OCR Failed";
      document.processingStatus = "failed";
      document.failureCode = "OCR_ADAPTER_REQUIRED";
      document.failureMessage = "OCR adapter required for this document.";
      await document.save();
      await failAiJob(job, error, "OCR adapter required for this financial document.");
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
    await failAiJob(job, error, "OCR failed while processing the financial document.");
    clearDashboardStatsCache();
    throw error;
  }
});

// Deprecated synchronous V1 extraction. No route imports this handler; V2 aliases enqueue DocumentExtractionJob records.
export const runFinancialDocumentExtraction = asyncHandler(async (req, res) => {
  const audit = await findAuditOrFail(req.params.auditId);
  assertAuditAccess({ user: req.user, audit });
  const document = await FinancialDocument.findOne({
    _id: req.params.documentId,
    auditId: audit.auditId
  });

  if (!document) {
    throw new ApiError(404, "Financial document not found");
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
    auditCategory: "Financial",
    auditId: audit.auditId,
    agentName: "AI Extraction Agent",
    logs: [`AI extraction requested for ${document.fileName}.`, "Loading configured extraction provider or deterministic fallback."]
  });

  document.failureCode = "";
  document.failureMessage = "";
  await document.save();

  try {
    const extractionResult = await extractWithConfiguredProvider({
      category: "Financial",
      ocrText: document.ocrText,
      documentType: document.detectedDocumentType || document.documentType,
      auditType: audit.auditType
    });
    await appendAiJobLog(
      job,
      `AI extraction provider: ${extractionResult.extractionSource || "Unknown"}${extractionResult.modelName ? ` / ${extractionResult.modelName}` : ""}. Confidence: ${Math.round((extractionResult.extractionConfidence || 0) * 100)}%.`
    );
    const extractedData = annotateExtractedDataRows(extractionResult.data, {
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

    const mergedExtractedData = mergeExtractedData(audit.extractedData, extractedData);
    const reviewTotals = calculateReviewTotals(mergedExtractedData);
    const updatedAudit = await FinancialAudit.findOneAndUpdate(
      { auditId: audit.auditId },
      {
        extractedData: mergedExtractedData,
        reviewCompleted: false,
        status: "Extracted",
        ...reviewTotals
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
      document: serializeDocument(document, "financial"),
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
    await failAiJob(job, error, "AI extraction failed while processing the financial document.");
    throw error;
  }
});

export const runFinancialAuditRules = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Financial",
    auditId: req.params.auditId,
    agentName: "Rule Check Agent",
    logs: ["Rule check requested by user.", "Loading financial audit data and active financial rules."]
  });

  try {
    const result = await runFinancialRuleEngine(req.params.auditId);
    await appendAiJobLog(job, `Findings generated: ${result.summary?.totalFindings || 0}.`);
    await completeAiJob(
      job,
      `Rule check completed with ${result.summary?.totalFindings || 0} finding${result.summary?.totalFindings === 1 ? "" : "s"}.`
    );

    clearDashboardStatsCache();

    res.json({
      success: true,
      ...result
    });
  } catch (error) {
    await failAiJob(job, error, "Rule check failed while processing financial audit rules.");
    throw error;
  }
});

export const downloadFinancialReportPdf = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Financial",
    auditId: req.params.auditId,
    agentName: "Report Agent",
    logs: ["PDF report generation requested by user."]
  });

  try {
    await appendAiJobLog(job, "Building financial report payload and rendering PDF.");
    await streamFinancialReportPdf(req.params.auditId, res);
    await FinancialAudit.updateOne({ auditId: req.params.auditId }, { status: "Report Generated" });
    await completeAiJob(job, "PDF exported successfully.");
    clearDashboardStatsCache();
  } catch (error) {
    await failAiJob(job, error, "PDF report generation failed.");
    throw error;
  }
});

export const exportFinancialReportExcel = asyncHandler(async (req, res) => {
  const job = await createAiJob({
    auditCategory: "Financial",
    auditId: req.params.auditId,
    agentName: "Report Agent",
    logs: ["Excel report export requested by user."]
  });

  try {
    await appendAiJobLog(job, "Building financial report workbook.");
    await streamFinancialReportExcel(req.params.auditId, res);
    await FinancialAudit.updateOne({ auditId: req.params.auditId }, { status: "Report Generated" });
    await completeAiJob(job, "Excel exported successfully.");
    clearDashboardStatsCache();
  } catch (error) {
    await failAiJob(job, error, "Excel report generation failed.");
    throw error;
  }
});
