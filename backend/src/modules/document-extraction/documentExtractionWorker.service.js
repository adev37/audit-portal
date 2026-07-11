import crypto from "crypto";
import os from "os";
import { env } from "../../config/env.js";
import { DocumentClassification } from "../../models/DocumentClassification.js";
import { DocumentExtractionJob } from "../../models/DocumentExtractionJob.js";
import { DocumentExtractionResult } from "../../models/DocumentExtractionResult.js";
import { DocumentProcessingResult } from "../../models/DocumentProcessingResult.js";
import { DocumentProcessingPage } from "../../models/DocumentProcessingPage.js";
import { documentRegistryForModel } from "../document-processing/documentModelRegistry.service.js";
import { classifyDocument } from "./classification.service.js";
import { extractDocumentV2 } from "./documentExtractionV2.service.js";
import { updateLegacyAuditSummary } from "./legacyExtractionAdapter.service.js";
import { DocumentExtractionError } from "./documentExtraction.errors.js";
import { purgeExpiredRawExtractionResponses } from "./documentExtractionCleanup.service.js";

const workerId = env.documentExtractionWorker.id || `${os.hostname()}:${process.pid}:${crypto.randomUUID()}`;
let busy = false; let timer; let cleanupTimer;

const safeLog = ({ job, operation, code = "EXTRACTION_OK", duration = 0 }) => console.info(JSON.stringify({
  event: "document_extraction", requestId: job.requestId || "", jobId: job.jobId, documentModel: job.documentModel,
  documentId: String(job.documentId), auditId: job.auditId, operation, attempt: job.attempt, duration, code
}));

export const claimNextExtractionJob = () => DocumentExtractionJob.findOneAndUpdate(
  { status: "queued", $expr: { $lt: ["$attempt", "$maxAttempts"] } },
  { $set: { status: "processing", stage: "classifying", lockedAt: new Date(), lockedBy: workerId, startedAt: new Date() }, $inc: { attempt: 1 } },
  { new: true, sort: { createdAt: 1 } }
);

const updateDocumentFailure = async (job, code, message) => {
  const registry = documentRegistryForModel(job.documentModel);
  await registry?.Model.updateOne({ _id: job.documentId }, { $set: { extractionStatus: "failed", extractionFailureCode: code, extractionFailureMessage: message, currentExtractionJob: job._id } });
};

const fail = async (job, error, started) => {
  const code = error?.code || "EXTRACTION_FAILED";
  const message = error instanceof DocumentExtractionError ? error.message : "Document extraction failed.";
  await DocumentExtractionJob.updateOne({ _id: job._id }, { $set: { status: "failed", stage: "failed", failedAt: new Date(), errorCode: code, errorMessage: message }, $unset: { activeKey: "", lockedAt: "", lockedBy: "" } });
  await updateDocumentFailure(job, code, message);
  safeLog({ job, operation: "failed", code, duration: Date.now() - started });
};

export const executeExtractionJob = async (job, extractor = extractDocumentV2) => {
  const started = Date.now();
  const registry = documentRegistryForModel(job.documentModel);
  const [document, processingResult] = await Promise.all([registry?.Model.findById(job.documentId), DocumentProcessingResult.findById(job.processingResultId)]);
  if (!document || !processingResult) return fail(job, new DocumentExtractionError({ code: "PROCESSING_RESULT_NOT_FOUND", statusCode: 404, message: "The document processing snapshot no longer exists." }), started);
  await registry.Model.updateOne({ _id: document._id }, { $set: { extractionStatus: "processing", currentExtractionJob: job._id } });
  const updateStage = async (stage) => DocumentExtractionJob.updateOne({ _id: job._id, status: "processing", lockedBy: workerId }, { $set: { stage, lockedAt: new Date() } });
  const heartbeat = setInterval(() => DocumentExtractionJob.updateOne({ _id: job._id, status: "processing", lockedBy: workerId }, { $set: { lockedAt: new Date() } }).catch(() => {}), Math.max(10000, Math.floor(env.documentExtractionWorker.lockTimeoutMs / 3)));
  heartbeat.unref?.();
  try {
    const pages = await DocumentProcessingPage.find({ resultId: processingResult._id }).sort({ pageNumber: 1 }).lean();
    const classification = await classifyDocument({ document, processingResult, pages, requestedBy: job.requestedBy });
    job.classificationId = classification._id;
    await DocumentExtractionJob.updateOne({ _id: job._id, lockedBy: workerId }, { $set: { classificationId: classification._id } });
    await registry.Model.updateOne({ _id: document._id }, { $set: { latestClassification: classification._id } });
    if (job.jobType === "classification") {
      const status = classification.requiresReview ? "needs_review" : "completed";
      await DocumentExtractionJob.updateOne({ _id: job._id, lockedBy: workerId }, { $set: { status, stage: status, completedAt: new Date() }, $unset: { activeKey: "", lockedAt: "", lockedBy: "" } });
      await registry.Model.updateOne({ _id: document._id }, { $set: { latestClassification: classification._id, currentExtractionJob: job._id } });
      safeLog({ job, operation: "classification", duration: Date.now() - started });
      return;
    }
    const output = await extractor({ document, processingResult, classification, allowDeterministicFallback: job.allowDeterministicFallback, updateStage });
    await updateStage("saving");
    const retentionMs = env.documentExtraction.rawResponseRetentionDays * 86400000;
    const rawPreview = output.provider.rawText ? String(output.provider.rawText).slice(0, env.documentExtraction.maxResponseBytes) : "";
    const result = await DocumentExtractionResult.create({
      documentModel: job.documentModel, documentId: document._id, auditId: job.auditId, processingResultId: processingResult._id,
      classificationId: classification._id, schemaType: output.extraction.schemaType, schemaVersion: output.extraction.schemaVersion,
      extractionVersion: job.extractionVersion, status: output.requiresReview ? "needs_review" : "completed", extractionMethod: output.extractionMethod,
      commonFields: output.extraction.commonFields, lineItems: output.extraction.lineItems, specializedFields: output.extraction.specializedFields,
      customFields: output.extraction.customFields, parties: output.extraction.parties, dates: output.extraction.dates,
      amounts: output.extraction.amounts, references: output.extraction.references,
      evidence: [], validationIssues: output.extraction.validationIssues, confidenceSummary: output.confidenceSummary,
      requiresReview: output.requiresReview, providerId: output.provider.providerId || null, modelId: output.provider.modelId || "",
      promptVersion: output.provider.promptVersion || (output.extractionMethod === "deterministic_fallback" ? "deterministic-v2" : ""),
      usage: output.provider.usage || {}, rawResponseDigest: output.provider.rawDigest || "", rawResponsePreview: rawPreview,
      rawResponseExpiresAt: rawPreview && retentionMs ? new Date(Date.now() + retentionMs) : null,
      currentValues: {}, createdBy: job.requestedBy, startedAt: job.startedAt, completedAt: new Date()
    });
    try {
      const status = output.requiresReview ? "needs_review" : "completed";
      await registry.Model.updateOne({ _id: document._id }, { $set: {
        latestExtractionResult: result._id, latestClassification: classification._id, currentExtractionJob: job._id,
        extractionStatus: status, extractionVersion: job.extractionVersion, extractionFailureCode: "", extractionFailureMessage: "",
        extractionSource: output.extractionMethod, extractionConfidence: output.confidenceSummary.overall,
        providerId: output.provider.providerId || null, modelName: output.provider.modelId || "", promptTemplateId: null,
        rawAiResponse: "", fieldConfidences: output.confidenceSummary.components, tokenUsage: output.provider.usage || {}, fallbackReason: output.extractionMethod === "deterministic_fallback" ? "Explicit deterministic fallback" : ""
      } });
      await updateLegacyAuditSummary({ result, document, classification });
      await DocumentExtractionJob.updateOne({ _id: job._id, lockedBy: workerId }, { $set: { status, stage: status, resultId: result._id, completedAt: new Date(), usage: output.provider.usage || {}, providerId: output.provider.providerId || null, modelId: output.provider.modelId || "", promptVersion: output.provider.promptVersion || "" }, $unset: { activeKey: "", lockedAt: "", lockedBy: "" } });
    } catch (error) {
      await DocumentExtractionResult.deleteOne({ _id: result._id });
      throw error;
    }
    safeLog({ job, operation: "extraction", duration: Date.now() - started });
  } catch (error) { await fail(job, error, started); } finally { clearInterval(heartbeat); }
};

export const recoverStaleExtractionJobs = async () => {
  const cutoff = new Date(Date.now() - env.documentExtractionWorker.lockTimeoutMs);
  await DocumentExtractionJob.updateMany({ status: "processing", lockedAt: { $lt: cutoff }, $expr: { $lt: ["$attempt", "$maxAttempts"] } }, { $set: { status: "queued", stage: "queued", lockedAt: null, lockedBy: "" } });
  const exhausted = await DocumentExtractionJob.find({ status: { $in: ["processing", "queued"] }, $or: [{ lockedAt: { $lt: cutoff } }, { lockedAt: null }], $expr: { $gte: ["$attempt", "$maxAttempts"] } }).lean();
  if (exhausted.length) {
    await DocumentExtractionJob.updateMany({ _id: { $in: exhausted.map((entry) => entry._id) } }, { $set: { status: "failed", stage: "failed", failedAt: new Date(), errorCode: "EXTRACTION_ATTEMPTS_EXHAUSTED", errorMessage: "Document extraction did not complete." }, $unset: { activeKey: "", lockedAt: "", lockedBy: "" } });
    await Promise.allSettled(exhausted.map((entry) => updateDocumentFailure(entry, "EXTRACTION_ATTEMPTS_EXHAUSTED", "Document extraction did not complete.")));
  }
};

export const runExtractionWorkerOnce = async (extractor = extractDocumentV2) => {
  if (busy) return false; busy = true;
  try { const job = await claimNextExtractionJob(); if (!job) return false; await executeExtractionJob(job, extractor); return true; }
  finally { busy = false; }
};
export const kickDocumentExtractionWorker = () => { if (!env.documentExtractionWorker.enabled) return false; setImmediate(() => runExtractionWorkerOnce().catch(() => {})); return true; };
export const startDocumentExtractionWorker = async () => { if (!env.documentExtractionWorker.enabled || timer) return timer || null; await recoverStaleExtractionJobs(); await purgeExpiredRawExtractionResponses(); timer = setInterval(() => runExtractionWorkerOnce().catch(() => {}), env.documentExtractionWorker.pollIntervalMs); cleanupTimer = setInterval(() => purgeExpiredRawExtractionResponses().catch(() => {}), 86400000); timer.unref?.(); cleanupTimer.unref?.(); kickDocumentExtractionWorker(); return timer; };
export const stopDocumentExtractionWorker = async () => { if (timer) clearInterval(timer); if (cleanupTimer) clearInterval(cleanupTimer); timer = null; cleanupTimer = null; while (busy) await new Promise((resolve) => setTimeout(resolve, 25)); };
