import crypto from "crypto";
import { env } from "../../config/env.js";
import { DocumentProcessingJob } from "../../models/DocumentProcessingJob.js";
import { DocumentProcessingResult } from "../../models/DocumentProcessingResult.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";
import { documentRegistryForKind } from "./documentModelRegistry.service.js";

export const serializeProcessingJob = (job) => job ? ({
  jobId: job.jobId,
  status: job.status,
  stage: job.stage,
  attempt: job.attempt,
  maxAttempts: job.maxAttempts,
  processingVersion: job.processingVersion,
  documentModel: job.documentModel,
  documentId: String(job.documentId),
  auditId: job.auditId,
  resultId: job.resultId,
  startedAt: job.startedAt,
  completedAt: job.completedAt,
  failedAt: job.failedAt,
  errorCode: job.errorCode,
  errorMessage: job.errorMessage,
  createdAt: job.createdAt,
  updatedAt: job.updatedAt
}) : null;

export const enqueueDocumentProcessing = async ({ kind, document, audit, user, force = false, processingVersion, requestId = "" }) => {
  await DocumentProcessingJob.init();
  const registry = documentRegistryForKind(kind);
  if (!registry) throw new DocumentProcessingError({ statusCode: 400, code: DOCUMENT_ERROR_CODES.UNSUPPORTED_DOCUMENT_TYPE, message: "Unsupported document namespace." });
  const baseVersion = processingVersion || env.documents.processingVersion;
  if (baseVersion !== env.documents.processingVersion) {
    throw new DocumentProcessingError({ statusCode: 409, code: DOCUMENT_ERROR_CODES.PROCESSING_VERSION_CONFLICT, message: "The requested processing version is unavailable." });
  }
  const documentActiveKey = `${registry.modelName}:${document._id}:ocr`;
  const baseKey = `${registry.modelName}:${document._id}:${baseVersion}:ocr`;
  const active = await DocumentProcessingJob.findOne({ activeKey: documentActiveKey });
  if (active) return { job: active, reused: true };
  if (!force) {
    const completedResult = await DocumentProcessingResult.findOne({
      documentModel: registry.modelName,
      documentId: document._id,
      processingVersion: baseVersion,
      status: { $in: ["completed", "needs_review"] }
    });
    if (completedResult) {
      const completedJob = await DocumentProcessingJob.findOne({ resultId: completedResult._id }).sort({ createdAt: -1 });
      if (completedJob) return { job: completedJob, reused: true };
    }
    const existing = await DocumentProcessingJob.findOne({ idempotencyKey: baseKey });
    if (existing) return { job: existing, reused: true };
  }

  const version = force ? `${baseVersion}-r-${Date.now()}-${crypto.randomUUID().slice(0, 8)}` : baseVersion;
  const activeKey = documentActiveKey;
  const idempotencyKey = force ? `${registry.modelName}:${document._id}:${version}:ocr` : baseKey;
  try {
    const job = await DocumentProcessingJob.create({
      documentModel: registry.modelName,
      documentId: document._id,
      auditId: audit?.auditId || document.auditId || "",
      status: "queued",
      stage: "queued",
      maxAttempts: env.documentProcessingWorker.maxAttempts,
      activeKey,
      idempotencyKey,
      processingVersion: version,
      baseProcessingVersion: baseVersion,
      requestedBy: user._id,
      requestId,
      force
    });
    await registry.Model.updateOne({ _id: document._id }, {
      $set: {
        processingStatus: "queued",
        ocrStatus: "Queued",
        currentProcessingJob: job._id,
        failureCode: "",
        failureMessage: "",
        processingError: ""
      }
    });
    return { job, reused: false };
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await DocumentProcessingJob.findOne({ $or: [{ activeKey }, { idempotencyKey }] });
      if (existing) return { job: existing, reused: true };
    }
    throw error;
  }
};

export const retryProcessingJob = async (job) => {
  if (job.status !== "failed") {
    throw new DocumentProcessingError({ statusCode: 409, code: DOCUMENT_ERROR_CODES.PROCESSING_ALREADY_ACTIVE, message: "Only failed processing jobs can be retried." });
  }
  if (job.attempt >= job.maxAttempts) {
    throw new DocumentProcessingError({ statusCode: 409, code: "PROCESSING_ATTEMPTS_EXHAUSTED", message: "This job has reached its retry limit. Use force reprocess to create a new version." });
  }
  const activeKey = `${job.documentModel}:${job.documentId}:ocr`;
  const updated = await DocumentProcessingJob.findOneAndUpdate(
    { _id: job._id, status: "failed", attempt: { $lt: job.maxAttempts } },
    {
      $set: { status: "queued", stage: "queued", activeKey, lockedAt: null, lockedBy: "", failedAt: null, errorCode: "", errorMessage: "" },
      $unset: { completedAt: "" }
    },
    { new: true }
  );
  if (!updated) throw new DocumentProcessingError({ statusCode: 409, code: DOCUMENT_ERROR_CODES.PROCESSING_ALREADY_ACTIVE, message: "The processing job could not be retried." });
  const registry = Object.values({ financial: documentRegistryForKind("financial"), legal: documentRegistryForKind("legal"), general: documentRegistryForKind("general") })
    .find((entry) => entry.modelName === updated.documentModel);
  await registry?.Model.updateOne({ _id: updated.documentId }, { $set: { processingStatus: "queued", ocrStatus: "Queued", currentProcessingJob: updated._id } });
  return updated;
};
