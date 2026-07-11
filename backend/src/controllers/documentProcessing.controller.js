import mongoose from "mongoose";
import { env } from "../config/env.js";
import { DocumentProcessingJob } from "../models/DocumentProcessingJob.js";
import { DocumentProcessingPage } from "../models/DocumentProcessingPage.js";
import { DocumentProcessingResult } from "../models/DocumentProcessingResult.js";
import { ROLES } from "../models/User.js";
import { accessIdForDocumentModel, documentRegistryForKind } from "../modules/document-processing/documentModelRegistry.service.js";
import { enqueueDocumentProcessing, retryProcessingJob, serializeProcessingJob } from "../modules/document-processing/documentProcessingJob.service.js";
import { getProcessingState, listProcessingPages, listProcessingResults } from "../modules/document-processing/documentProcessingResult.service.js";
import { kickDocumentProcessingWorker } from "../modules/document-processing/documentProcessingWorker.service.js";
import { ocrClient } from "../modules/document-processing/ocrClient.service.js";
import { resolveAuthorizedDocument } from "../services/documentAuthorization.service.js";
import { serializeDocument } from "../services/documentSerialization.service.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const booleanValue = (value) => value === true || String(value || "").toLowerCase() === "true";
const assertForceAuthorized = (force, user) => {
  if (force && ![ROLES.ADMIN, ROLES.AUDITOR].includes(user?.role)) {
    throw new ApiError(403, "You are not authorized to force reprocess this document");
  }
};

const enqueueResolved = async ({ resolved, req, force }) => {
  const queued = await enqueueDocumentProcessing({
    kind: resolved.kind,
    document: resolved.document,
    audit: resolved.audit,
    user: req.user,
    force,
    processingVersion: req.body?.processingVersion,
    requestId: req.requestId
  });
  if (!queued.reused || queued.job.status === "queued") kickDocumentProcessingWorker();
  return queued;
};

export const startDocumentProcessing = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const force = booleanValue(req.body?.force);
  assertForceAuthorized(force, req.user);
  const queued = await enqueueResolved({ resolved, req, force });
  const refreshedDocument = await documentRegistryForKind(resolved.kind).Model.findById(resolved.document._id);
  res.status(queued.reused && queued.job.status === "completed" ? 200 : 202).json({
    success: true,
    reused: queued.reused,
    jobId: queued.job.jobId,
    status: queued.job.status,
    documentAccessId: req.params.documentId,
    processingVersion: queued.job.processingVersion,
    job: serializeProcessingJob(queued.job),
    document: serializeDocument(refreshedDocument, resolved.kind)
  });
});

export const getDocumentProcessing = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const registry = documentRegistryForKind(resolved.kind);
  const [job, state, refreshedDocument] = await Promise.all([
    DocumentProcessingJob.findOne({ documentModel: registry.modelName, documentId: resolved.document._id }).sort({ createdAt: -1 }),
    getProcessingState({ documentModel: registry.modelName, documentId: resolved.document._id }),
    registry.Model.findById(resolved.document._id)
  ]);
  res.json({
    success: true,
    document: serializeDocument(refreshedDocument, resolved.kind),
    job: serializeProcessingJob(job),
    ...state
  });
});

export const getDocumentProcessingResults = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const registry = documentRegistryForKind(resolved.kind);
  const results = await listProcessingResults({
    documentModel: registry.modelName,
    documentId: resolved.document._id,
    page: req.query.page,
    limit: req.query.limit
  });
  res.json({ success: true, ...results });
});

export const getDocumentProcessingPages = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const registry = documentRegistryForKind(resolved.kind);
  if (req.query.resultId && !mongoose.isValidObjectId(req.query.resultId)) throw new ApiError(400, "Invalid processing result identifier");
  const pages = await listProcessingPages({
    documentModel: registry.modelName,
    documentId: resolved.document._id,
    resultId: req.query.resultId,
    page: req.query.page,
    limit: req.query.limit,
    includeEvidence: booleanValue(req.query.includeEvidence)
  });
  res.json({ success: true, ...pages });
});

const authorizeJob = async (job, user) => {
  if (!job) throw new ApiError(404, "Document processing job not found");
  const accessId = accessIdForDocumentModel(job.documentModel, job.documentId);
  return resolveAuthorizedDocument({ accessId, user });
};

export const getDocumentProcessingJob = asyncHandler(async (req, res) => {
  const job = await DocumentProcessingJob.findOne({ jobId: req.params.jobId });
  await authorizeJob(job, req.user);
  res.json({ success: true, job: serializeProcessingJob(job) });
});

export const retryDocumentProcessingJob = asyncHandler(async (req, res) => {
  const job = await DocumentProcessingJob.findOne({ jobId: req.params.jobId });
  await authorizeJob(job, req.user);
  const retried = await retryProcessingJob(job);
  kickDocumentProcessingWorker();
  res.status(202).json({ success: true, jobId: retried.jobId, status: retried.status, job: serializeProcessingJob(retried) });
});

export const getDocumentProcessingPage = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.resultId)) throw new ApiError(400, "Invalid processing result identifier");
  const pageNumber = Number(req.params.pageNumber);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new ApiError(400, "Invalid page number");
  const result = await DocumentProcessingResult.findById(req.params.resultId);
  if (!result) throw new ApiError(404, "Document processing result not found");
  await resolveAuthorizedDocument({ accessId: accessIdForDocumentModel(result.documentModel, result.documentId), user: req.user });
  const page = await DocumentProcessingPage.findOne({ resultId: result._id, pageNumber }).lean();
  if (!page) throw new ApiError(404, "Document processing page not found");
  res.json({ success: true, page });
});

export const getOcrServiceHealth = asyncHandler(async (req, res) => {
  const health = await ocrClient.health();
  res.json({ success: true, enabled: env.ocrService.enabled, available: health.available });
});

const legacyStarter = (kind) => asyncHandler(async (req, res) => {
  const accessId = `${kind}_${req.params.documentId}`;
  const resolved = await resolveAuthorizedDocument({ accessId, user: req.user });
  if (resolved.audit?.auditId !== req.params.auditId) throw new ApiError(404, "Document not found in this audit");
  req.body = { ...(req.body || {}), force: booleanValue(req.query.force ?? req.body?.force) };
  assertForceAuthorized(req.body.force, req.user);
  const queued = await enqueueResolved({ resolved, req, force: req.body.force });
  res.status(202).json({
    success: true,
    reused: queued.reused,
    jobId: queued.job.jobId,
    status: queued.job.status,
    documentAccessId: accessId,
    processingVersion: queued.job.processingVersion,
    job: serializeProcessingJob(queued.job),
    document: serializeDocument(await documentRegistryForKind(kind).Model.findById(resolved.document._id), kind)
  });
});

export const startLegacyFinancialDocumentProcessing = legacyStarter("financial");
export const startLegacyLegalDocumentProcessing = legacyStarter("legal");
