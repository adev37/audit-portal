import { DocumentProcessingPage } from "../../models/DocumentProcessingPage.js";
import { DocumentProcessingResult } from "../../models/DocumentProcessingResult.js";
import { determineProcessingOutcome } from "./documentQuality.service.js";
import { documentRegistryForModel } from "./documentModelRegistry.service.js";

const safePlainText = (pages) => pages
  .map((page) => page.text ? `--- Page ${page.pageNumber} ---\n${page.text}` : "")
  .filter(Boolean)
  .join("\n\n")
  .slice(0, 2_000_000);

const resultSummary = (result) => ({
  _id: result._id,
  processingVersion: result.processingVersion,
  schemaVersion: result.schemaVersion,
  status: result.status,
  processorType: result.processorType,
  processingStrategy: result.processingStrategy,
  evidenceType: result.evidenceType,
  overallConfidence: result.overallConfidence,
  confidenceSource: result.confidenceSource,
  qualityScore: result.qualityScore,
  requiresReview: result.requiresReview,
  detectedLanguage: result.detectedLanguage,
  pageCount: result.pageCount,
  warnings: result.warnings,
  errors: result.errors,
  ocrEngine: result.ocrEngine,
  ocrEngineVersion: result.ocrEngineVersion,
  completedAt: result.completedAt,
  failedAt: result.failedAt,
  createdAt: result.createdAt
});

export const serializeProcessingResult = resultSummary;

export const persistProcessingResult = async ({ job, output, processorType }) => {
  const outcome = determineProcessingOutcome(output);
  const existing = await DocumentProcessingResult.findOne({
    documentModel: job.documentModel,
    documentId: job.documentId,
    processingVersion: job.processingVersion
  });
  if (existing?.status === "completed" || existing?.status === "needs_review") {
    return { result: existing, outcome: { status: existing.status, code: "", message: "" } };
  }
  if (existing) {
    await DocumentProcessingPage.deleteMany({ resultId: existing._id });
    await DocumentProcessingResult.deleteOne({ _id: existing._id });
  }

  const plainText = safePlainText(output.pages);
  const processorMetadata = output.processorMetadata || {};
  const result = await DocumentProcessingResult.create({
    documentModel: job.documentModel,
    documentId: job.documentId,
    auditId: job.auditId,
    processingVersion: job.processingVersion,
    schemaVersion: output.schemaVersion,
    status: "processing",
    processorType,
    processingStrategy: output.document.processingStrategy,
    evidenceType: output.document.evidenceType,
    startedAt: job.startedAt,
    attemptCount: job.attempt,
    overallConfidence: output.document.overallConfidence,
    confidenceSource: output.document.confidenceSource,
    qualityScore: output.document.qualityScore,
    requiresReview: outcome.status !== "completed",
    detectedLanguage: output.document.detectedLanguage,
    pageCount: output.document.pageCount,
    plainText,
    warnings: output.warnings,
    errors: output.errors,
    processorMetadata,
    ocrEngine: processorMetadata.ocrEngine || processorMetadata.processor || processorType,
    ocrEngineVersion: processorMetadata.ocrEngineVersion || (processorMetadata.ocrEngineVersions || []).join(",")
  });

  try {
    if (output.pages.length) {
      await DocumentProcessingPage.insertMany(output.pages.map((page) => ({
        resultId: result._id,
        documentId: job.documentId,
        ...page
      })));
    }
    result.status = outcome.status;
    result.requiresReview = outcome.status === "needs_review";
    result.completedAt = outcome.status === "failed" ? null : new Date();
    result.failedAt = outcome.status === "failed" ? new Date() : null;
    await result.save();

    const entry = documentRegistryForModel(job.documentModel);
    const document = await entry.Model.findById(job.documentId);
    if (document) {
      const hasPriorSuccessfulResult = Boolean(document.latestProcessingResult);
      const compatibilityPages = output.pages.map((page) => ({
        pageNumber: page.pageNumber,
        confidence: page.confidence,
        strategy: page.strategy,
        error: page.strategy === "failed" ? "Page processing failed" : ""
      }));
      const common = {
        currentProcessingJob: null,
        processingVersion: job.processingVersion,
        processingStrategy: output.document.processingStrategy,
        qualityScore: output.document.qualityScore,
        requiresReview: outcome.status === "needs_review",
        detectedLanguage: output.document.detectedLanguage,
        failureCode: outcome.status === "failed" ? outcome.code : "",
        failureMessage: outcome.status === "failed" ? outcome.message : "",
        processingError: outcome.status === "failed" ? outcome.message : "",
        processedAt: new Date()
      };
      if (outcome.status !== "failed" || !hasPriorSuccessfulResult) {
        Object.assign(common, {
          ocrText: plainText,
          ocrConfidence: output.document.overallConfidence,
          ocrProvider: result.ocrEngine,
          pageCount: output.document.pageCount,
          pages: compatibilityPages,
          ocrWarnings: output.warnings.map((warning) => warning.message),
          ocrStatus: outcome.status === "completed" ? "Completed" : outcome.status === "needs_review" ? "Needs Review" : "Failed",
          status: outcome.status === "completed" ? "OCR Completed" : outcome.status === "needs_review" ? "Needs Review" : "OCR Failed"
        });
      }
      if (outcome.status === "failed") {
        Object.assign(common, { ocrStatus: "Failed", status: "OCR Failed" });
      }
      if (outcome.status !== "failed") common.latestProcessingResult = result._id;
      common.processingStatus = outcome.status;
      await entry.Model.updateOne({ _id: job.documentId }, { $set: common });
    }
    return { result, outcome };
  } catch (error) {
    await Promise.allSettled([
      DocumentProcessingPage.deleteMany({ resultId: result._id }),
      DocumentProcessingResult.deleteOne({ _id: result._id })
    ]);
    throw error;
  }
};

export const markDocumentProcessingFailed = async ({ job, code, message }) => {
  const entry = documentRegistryForModel(job.documentModel);
  const document = await entry?.Model.findById(job.documentId).select("latestProcessingResult ocrStatus");
  if (!document) return;
  const update = {
    processingStatus: "failed",
    currentProcessingJob: null,
    failureCode: code,
    failureMessage: message,
    processingError: message,
    processedAt: new Date()
  };
  update.ocrStatus = "Failed";
  update.status = "OCR Failed";
  await entry.Model.updateOne({ _id: job.documentId }, { $set: update });
};

export const getProcessingState = async ({ documentModel, documentId }) => {
  const [latestResult, preferredResult] = await Promise.all([
    DocumentProcessingResult.findOne({ documentModel, documentId }).sort({ createdAt: -1 }),
    DocumentProcessingResult.findOne({ documentModel, documentId, status: { $in: ["completed", "needs_review", "legacy"] } }).sort({ createdAt: -1 })
  ]);
  const selected = preferredResult || latestResult;
  const pages = selected
    ? await DocumentProcessingPage.find({ resultId: selected._id })
      .sort({ pageNumber: 1 })
      .select("pageNumber width height rotation strategy confidence confidenceSource qualityScore qualityIssues")
      .lean()
    : [];
  return {
    latestResult: latestResult ? resultSummary(latestResult) : null,
    result: selected ? resultSummary(selected) : null,
    pages
  };
};

export const listProcessingResults = async ({ documentModel, documentId, page = 1, limit = 20 }) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const safePage = Math.max(Number(page) || 1, 1);
  const filter = { documentModel, documentId };
  const [items, total] = await Promise.all([
    DocumentProcessingResult.find(filter).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit),
    DocumentProcessingResult.countDocuments(filter)
  ]);
  return { items: items.map(resultSummary), page: safePage, limit: safeLimit, total };
};

export const listProcessingPages = async ({ documentModel, documentId, resultId, page = 1, limit = 25, includeEvidence = false }) => {
  const result = resultId
    ? await DocumentProcessingResult.findOne({ _id: resultId, documentModel, documentId })
    : await DocumentProcessingResult.findOne({ documentModel, documentId, status: { $in: ["completed", "needs_review", "legacy"] } }).sort({ createdAt: -1 });
  if (!result) return { result: null, items: [], page: 1, limit: Math.min(Math.max(Number(limit) || 25, 1), 100), total: 0 };
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const filter = { resultId: result._id };
  const query = DocumentProcessingPage.find(filter).sort({ pageNumber: 1 }).skip((safePage - 1) * safeLimit).limit(safeLimit);
  if (!includeEvidence) query.select("pageNumber width height rotation strategy text confidence confidenceSource qualityScore qualityIssues preprocessing");
  const [items, total] = await Promise.all([query.lean(), DocumentProcessingPage.countDocuments(filter)]);
  return { result: resultSummary(result), items, page: safePage, limit: safeLimit, total };
};

export const deleteDocumentProcessingRecords = async ({ documentModel, documentId, auditId }) => {
  const resultFilter = documentId ? { documentModel, documentId } : { auditId };
  const results = await DocumentProcessingResult.find(resultFilter).select("_id").lean();
  const resultIds = results.map((result) => result._id);
  await Promise.all([
    resultIds.length ? DocumentProcessingPage.deleteMany({ resultId: { $in: resultIds } }) : Promise.resolve(),
    DocumentProcessingResult.deleteMany(resultFilter),
    import("../../models/DocumentProcessingJob.js").then(({ DocumentProcessingJob }) =>
      DocumentProcessingJob.deleteMany(documentId ? { documentModel, documentId } : { auditId })
    )
  ]);
};
