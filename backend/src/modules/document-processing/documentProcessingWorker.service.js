import crypto from "crypto";
import os from "os";
import { env } from "../../config/env.js";
import { DocumentProcessingJob } from "../../models/DocumentProcessingJob.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";
import { documentRegistryForModel } from "./documentModelRegistry.service.js";
import { markDocumentProcessingFailed, persistProcessingResult } from "./documentProcessingResult.service.js";
import { processDocumentV2 } from "./documentProcessingV2.service.js";

const workerId = env.documentProcessingWorker.id || `${os.hostname()}:${process.pid}:${crypto.randomUUID()}`;
let busy = false;
let timer;

const logProcessing = ({ job, operation, strategy = "", duration = 0, pageCount = 0, code = "DOCUMENT_PROCESSING_OK" }) => {
  console.info(JSON.stringify({
    event: "document_processing",
    requestId: job.requestId || "",
    jobId: job.jobId,
    documentModel: job.documentModel,
    documentId: String(job.documentId),
    auditId: job.auditId,
    processor: operation,
    processingStrategy: strategy,
    attempt: job.attempt,
    duration,
    pageCount,
    code
  }));
};

export const recoverStaleProcessingJobs = async () => {
  const cutoff = new Date(Date.now() - env.documentProcessingWorker.lockTimeoutMs);
  await DocumentProcessingJob.updateMany(
    { status: "processing", lockedAt: { $lt: cutoff }, $expr: { $lt: ["$attempt", "$maxAttempts"] } },
    { $set: { status: "queued", stage: "queued", lockedAt: null, lockedBy: "", errorCode: "", errorMessage: "" } }
  );
  const exhausted = await DocumentProcessingJob.find(
    { status: "processing", lockedAt: { $lt: cutoff }, $expr: { $gte: ["$attempt", "$maxAttempts"] } },
  ).lean();
  await DocumentProcessingJob.updateMany(
    { _id: { $in: exhausted.map((job) => job._id) } },
    { $set: { status: "failed", stage: "failed", failedAt: new Date(), errorCode: "PROCESSING_LOCK_EXPIRED", errorMessage: "Processing did not complete." }, $unset: { activeKey: "" } }
  );
  await Promise.allSettled(exhausted.map((job) => markDocumentProcessingFailed({
    job,
    code: "PROCESSING_LOCK_EXPIRED",
    message: "Processing did not complete."
  })));
  const exhaustedQueued = await DocumentProcessingJob.find({ status: "queued", $expr: { $gte: ["$attempt", "$maxAttempts"] } }).lean();
  if (exhaustedQueued.length) {
    await DocumentProcessingJob.updateMany(
      { _id: { $in: exhaustedQueued.map((job) => job._id) } },
      { $set: { status: "failed", stage: "failed", failedAt: new Date(), errorCode: "PROCESSING_ATTEMPTS_EXHAUSTED", errorMessage: "Processing did not complete." }, $unset: { activeKey: "" } }
    );
    await Promise.allSettled(exhaustedQueued.map((job) => markDocumentProcessingFailed({ job, code: "PROCESSING_ATTEMPTS_EXHAUSTED", message: "Processing did not complete." })));
  }
};

export const claimNextProcessingJob = () => DocumentProcessingJob.findOneAndUpdate(
  { status: "queued", $expr: { $lt: ["$attempt", "$maxAttempts"] } },
  {
    $set: { status: "processing", stage: "analyzing", lockedAt: new Date(), lockedBy: workerId, startedAt: new Date() },
    $inc: { attempt: 1 }
  },
  { new: true, sort: { createdAt: 1 } }
);

export const executeProcessingJob = async (job, processor = processDocumentV2) => {
  const started = Date.now();
  const registry = documentRegistryForModel(job.documentModel);
  const document = await registry?.Model.findById(job.documentId);
  if (!document) {
    const error = new DocumentProcessingError({ statusCode: 404, code: DOCUMENT_ERROR_CODES.FILE_NOT_FOUND, message: "The document record no longer exists." });
    await failJob(job, error, started);
    return;
  }
  await registry.Model.updateOne({ _id: document._id }, { $set: { processingStatus: "processing", ocrStatus: "Processing", currentProcessingJob: job._id } });
  const updateStage = async (stage) => {
    job.stage = stage;
    job.lockedAt = new Date();
    await DocumentProcessingJob.updateOne({ _id: job._id, lockedBy: workerId }, { $set: { stage, lockedAt: job.lockedAt } });
  };
  const heartbeat = setInterval(() => {
    DocumentProcessingJob.updateOne(
      { _id: job._id, status: "processing", lockedBy: workerId },
      { $set: { lockedAt: new Date() } }
    ).catch(() => {});
  }, Math.max(10_000, Math.floor(env.documentProcessingWorker.lockTimeoutMs / 3)));
  heartbeat.unref?.();
  try {
    const { output, processorType } = await processor({ document, updateStage });
    await updateStage("saving_result");
    const { result, outcome } = await persistProcessingResult({ job, output, processorType });
    if (outcome.status === "failed") {
      const failure = new DocumentProcessingError({ statusCode: 422, code: outcome.code, message: outcome.message });
      failure.resultId = result._id;
      await failJob(job, failure, started, output.document.processingStrategy, output.document.pageCount);
      return;
    }
    await DocumentProcessingJob.updateOne(
      { _id: job._id, lockedBy: workerId },
      {
        $set: {
          status: "completed",
          stage: outcome.status === "needs_review" ? "needs_review" : "completed",
          completedAt: new Date(),
          resultId: result._id,
          errorCode: "",
          errorMessage: ""
        },
        $unset: { activeKey: "", lockedAt: "", lockedBy: "" }
      }
    );
    logProcessing({ job, operation: processorType, strategy: output.document.processingStrategy, duration: Date.now() - started, pageCount: output.document.pageCount });
  } catch (error) {
    await failJob(job, error, started);
  } finally {
    clearInterval(heartbeat);
  }
};

const failJob = async (job, error, started, strategy = "", pageCount = 0) => {
  const code = error?.code || "PROCESSING_FAILED";
  const message = error instanceof DocumentProcessingError ? error.message : "Document processing failed.";
  await DocumentProcessingJob.updateOne(
    { _id: job._id },
    {
      $set: { status: "failed", stage: "failed", failedAt: new Date(), resultId: error?.resultId || null, errorCode: code, errorMessage: message },
      $unset: { activeKey: "", lockedAt: "", lockedBy: "" }
    }
  );
  await markDocumentProcessingFailed({ job, code, message });
  logProcessing({ job, operation: "failed", strategy, duration: Date.now() - started, pageCount, code });
};

export const runProcessingWorkerOnce = async (processor = processDocumentV2) => {
  if (busy) return false;
  busy = true;
  try {
    const job = await claimNextProcessingJob();
    if (!job) return false;
    await executeProcessingJob(job, processor);
    return true;
  } finally {
    busy = false;
  }
};

export const kickDocumentProcessingWorker = () => {
  if (!env.documentProcessingWorker.enabled) return false;
  setImmediate(() => runProcessingWorkerOnce().catch(() => {}));
  return true;
};

export const startDocumentProcessingWorker = async () => {
  if (!env.documentProcessingWorker.enabled) return null;
  if (timer) return timer;
  await recoverStaleProcessingJobs();
  timer = setInterval(() => runProcessingWorkerOnce().catch(() => {}), env.documentProcessingWorker.pollIntervalMs);
  timer.unref?.();
  kickDocumentProcessingWorker();
  return timer;
};

export const stopDocumentProcessingWorker = async () => {
  if (timer) clearInterval(timer);
  timer = null;
  while (busy) await new Promise((resolve) => setTimeout(resolve, 25));
};
