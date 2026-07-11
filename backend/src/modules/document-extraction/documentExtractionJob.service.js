import crypto from "crypto";
import { env } from "../../config/env.js";
import { DocumentExtractionJob } from "../../models/DocumentExtractionJob.js";
import { DocumentExtractionResult } from "../../models/DocumentExtractionResult.js";
import { DocumentProcessingResult } from "../../models/DocumentProcessingResult.js";
import { documentRegistryForKind, documentRegistryForModel } from "../document-processing/documentModelRegistry.service.js";
import { DocumentExtractionError, EXTRACTION_ERROR_CODES } from "./documentExtraction.errors.js";

export const serializeExtractionJob = (job) => job ? ({
  jobId: job.jobId, jobType: job.jobType, status: job.status, stage: job.stage, attempt: job.attempt,
  maxAttempts: job.maxAttempts, extractionVersion: job.extractionVersion, classificationVersion: job.classificationVersion,
  documentModel: job.documentModel, auditId: job.auditId, resultId: job.resultId, classificationId: job.classificationId,
  startedAt: job.startedAt, completedAt: job.completedAt, failedAt: job.failedAt,
  errorCode: job.errorCode, errorMessage: job.errorMessage, createdAt: job.createdAt, updatedAt: job.updatedAt
}) : null;

const resolveSnapshot = async ({ documentModel, document }) => {
  const result = document.currentProcessingResult
    ? await DocumentProcessingResult.findById(document.currentProcessingResult)
    : await DocumentProcessingResult.findOne({ documentModel, documentId: document._id, status: { $in: ["completed", "needs_review"] } }).sort({ completedAt: -1 });
  if (!result) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.PROCESSING_RESULT_NOT_FOUND, statusCode: 409, message: "Complete document processing before extraction." });
  if (result.status === "needs_review") return result;
  if (result.status !== "completed") throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.OCR_NOT_COMPLETED, statusCode: 409, message: "Document processing is not complete." });
  return result;
};

export const enqueueDocumentExtraction = async ({ kind, document, audit, user, jobType = "extraction", force = false, allowNeedsReview = false, allowDeterministicFallback = false, requestId = "" }) => {
  await DocumentExtractionJob.init();
  const registry = documentRegistryForKind(kind);
  const processingResult = await resolveSnapshot({ documentModel: registry.modelName, document });
  if (processingResult.status === "needs_review" && !allowNeedsReview) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.OCR_REVIEW_REQUIRED, statusCode: 409, message: "This OCR result needs review. Explicitly allow reviewed extraction to continue." });
  const activeKey = `${registry.modelName}:${document._id}:${processingResult._id}:${jobType}`;
  const active = await DocumentExtractionJob.findOne({ activeKey });
  if (active) return { job: active, reused: true };
  const baseVersion = jobType === "classification" ? env.documentExtraction.classificationVersion : env.documentExtraction.version;
  if (!force && jobType === "extraction") {
    const result = await DocumentExtractionResult.findOne({ documentModel: registry.modelName, documentId: document._id, processingResultId: processingResult._id, extractionVersion: baseVersion, status: { $in: ["completed", "needs_review"] } });
    if (result) {
      const completed = await DocumentExtractionJob.findOne({ resultId: result._id }).sort({ createdAt: -1 });
      if (completed) return { job: completed, reused: true };
    }
  }
  const version = force ? `${baseVersion}-r-${Date.now()}-${crypto.randomUUID().slice(0, 8)}` : baseVersion;
  const idempotencyKey = `${activeKey}:${version}`;
  try {
    const job = await DocumentExtractionJob.create({
      jobType, documentModel: registry.modelName, documentId: document._id, auditId: audit?.auditId || document.auditId || "",
      processingResultId: processingResult._id, activeKey, idempotencyKey, extractionVersion: version,
      baseExtractionVersion: baseVersion, classificationVersion: env.documentExtraction.classificationVersion,
      maxAttempts: env.documentExtractionWorker.maxAttempts, requestedBy: user._id, requestId,
      allowNeedsReview, allowDeterministicFallback, force
    });
    await registry.Model.updateOne({ _id: document._id }, { $set: { extractionStatus: "queued", extractionVersion: version, currentExtractionJob: job._id, extractionFailureCode: "", extractionFailureMessage: "" } });
    return { job, reused: false };
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await DocumentExtractionJob.findOne({ $or: [{ activeKey }, { idempotencyKey }] });
      if (existing) return { job: existing, reused: true };
    }
    throw error;
  }
};

export const retryExtractionJob = async (job) => {
  if (job.status !== "failed") throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.EXTRACTION_ALREADY_ACTIVE, statusCode: 409, message: "Only failed extraction jobs can be retried." });
  if (job.attempt >= job.maxAttempts) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.EXTRACTION_ATTEMPTS_EXHAUSTED, statusCode: 409, message: "This extraction job has reached its retry limit." });
  const activeKey = `${job.documentModel}:${job.documentId}:${job.processingResultId}:${job.jobType}`;
  const updated = await DocumentExtractionJob.findOneAndUpdate({ _id: job._id, status: "failed", attempt: { $lt: job.maxAttempts } }, { $set: { status: "queued", stage: "queued", activeKey, lockedAt: null, lockedBy: "", failedAt: null, errorCode: "", errorMessage: "" } }, { new: true });
  const registry = documentRegistryForModel(job.documentModel);
  await registry?.Model.updateOne({ _id: job.documentId }, { $set: { extractionStatus: "queued", currentExtractionJob: job._id, extractionFailureCode: "", extractionFailureMessage: "" } });
  return updated;
};

