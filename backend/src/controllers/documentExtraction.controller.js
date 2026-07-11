import mongoose from "mongoose";
import { DocumentClassification } from "../models/DocumentClassification.js";
import { DocumentExtractionFieldCorrection } from "../models/DocumentExtractionFieldCorrection.js";
import { DocumentExtractionJob } from "../models/DocumentExtractionJob.js";
import { DocumentExtractionResult } from "../models/DocumentExtractionResult.js";
import { ROLES } from "../models/User.js";
import { accessIdForDocumentModel, documentRegistryForKind } from "../modules/document-processing/documentModelRegistry.service.js";
import { enqueueDocumentExtraction, retryExtractionJob, serializeExtractionJob } from "../modules/document-extraction/documentExtractionJob.service.js";
import { kickDocumentExtractionWorker } from "../modules/document-extraction/documentExtractionWorker.service.js";
import { EXTRACTION_ERROR_CODES, DocumentExtractionError } from "../modules/document-extraction/documentExtraction.errors.js";
import { resolveAuthorizedDocument } from "../services/documentAuthorization.service.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const bool = (value) => value === true || String(value || "").toLowerCase() === "true";
const bounded = (value, fallback, max) => Math.min(max, Math.max(1, Number.parseInt(value, 10) || fallback));
const serializeResult = (result) => result ? ({
  id: result._id, documentModel: result.documentModel, documentId: result.documentId, processingResultId: result.processingResultId,
  classificationId: result.classificationId, schemaType: result.schemaType, schemaVersion: result.schemaVersion,
  extractionVersion: result.extractionVersion, status: result.status, extractionMethod: result.extractionMethod,
  commonFields: result.commonFields, lineItems: result.lineItems, specializedFields: result.specializedFields,
  customFields: result.customFields, parties: result.parties, dates: result.dates, amounts: result.amounts,
  references: result.references, validationIssues: result.validationIssues, confidenceSummary: result.confidenceSummary,
  requiresReview: result.requiresReview, modelId: result.modelId, promptVersion: result.promptVersion,
  providerId: result.providerId || null,
  currentValues: result.currentValues, revision: result.revision, createdAt: result.createdAt, completedAt: result.completedAt
}) : null;

const enqueue = (jobType) => asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const force = bool(req.body?.force);
  if (force && ![ROLES.ADMIN, ROLES.AUDITOR].includes(req.user.role)) throw new ApiError(403, "You are not authorized to force extraction");
  const queued = await enqueueDocumentExtraction({ kind: resolved.kind, document: resolved.document, audit: resolved.audit, user: req.user, jobType, force, allowNeedsReview: bool(req.body?.allowNeedsReview), allowDeterministicFallback: bool(req.body?.allowDeterministicFallback), requestId: req.requestId });
  if (!queued.reused || queued.job.status === "queued") kickDocumentExtractionWorker();
  res.status(queued.reused && ["completed", "needs_review"].includes(queued.job.status) ? 200 : 202).json({ success: true, reused: queued.reused, jobId: queued.job.jobId, status: queued.job.status, documentAccessId: req.params.documentId, extractionVersion: queued.job.extractionVersion, job: serializeExtractionJob(queued.job) });
});

export const classifyDocumentRequest = enqueue("classification");
export const extractDocumentRequest = enqueue("extraction");

export const getDocumentExtractionState = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const model = documentRegistryForKind(resolved.kind).modelName;
  const [job, classification, result] = await Promise.all([
    DocumentExtractionJob.findOne({ documentModel: model, documentId: resolved.document._id }).sort({ createdAt: -1 }),
    DocumentClassification.findOne({ documentModel: model, documentId: resolved.document._id }).sort({ createdAt: -1 }),
    DocumentExtractionResult.findOne({ documentModel: model, documentId: resolved.document._id, status: { $in: ["completed", "needs_review"] } }).sort({ createdAt: -1 })
  ]);
  res.json({ success: true, extractionStatus: resolved.document.extractionStatus, job: serializeExtractionJob(job), classification, result: serializeResult(result) });
});

export const listDocumentExtractionResults = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const model = documentRegistryForKind(resolved.kind).modelName;
  const page = bounded(req.query.page, 1, 100000); const limit = bounded(req.query.limit, 10, 50);
  const filter = { documentModel: model, documentId: resolved.document._id };
  const [items, total] = await Promise.all([DocumentExtractionResult.find(filter).select("documentModel documentId processingResultId classificationId schemaType schemaVersion extractionVersion status extractionMethod validationIssues confidenceSummary requiresReview modelId promptVersion revision createdAt completedAt").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), DocumentExtractionResult.countDocuments(filter)]);
  res.json({ success: true, items: items.map(serializeResult), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getDocumentClassification = asyncHandler(async (req, res) => {
  const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
  const model = documentRegistryForKind(resolved.kind).modelName;
  const classification = await DocumentClassification.findOne({ documentModel: model, documentId: resolved.document._id }).sort({ createdAt: -1 });
  res.json({ success: true, classification });
});

const authorizeResult = async (id, user) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, "Invalid extraction result identifier");
  const result = await DocumentExtractionResult.findById(id);
  if (!result) throw new ApiError(404, "Extraction result not found");
  await resolveAuthorizedDocument({ accessId: accessIdForDocumentModel(result.documentModel, result.documentId), user });
  return result;
};

export const getExtractionResult = asyncHandler(async (req, res) => res.json({ success: true, result: serializeResult(await authorizeResult(req.params.resultId, req.user)) }));
export const listExtractionCorrections = asyncHandler(async (req, res) => {
  const result = await authorizeResult(req.params.resultId, req.user);
  const limit = bounded(req.query.limit, 50, 200);
  const corrections = await DocumentExtractionFieldCorrection.find({ extractionResultId: result._id }).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ success: true, corrections });
});

const validPath = (path) => /^(commonFields|specializedFields)\.[A-Za-z][A-Za-z0-9_]{0,63}$/.test(path) || /^lineItems\.\d{1,4}\.(description|quantity|unitPrice|amount|taxRate|categorySuggestion)$/.test(path) || /^customFields\.\d{1,3}\.field$/.test(path);
const getPath = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);
const setPath = (object, path, value) => { const keys = path.split("."); let cursor = object; keys.slice(0, -1).forEach((key) => { if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {}; cursor = cursor[key]; }); cursor[keys.at(-1)] = value; };

export const correctExtractionField = asyncHandler(async (req, res) => {
  const result = await authorizeResult(req.params.resultId, req.user);
  const { fieldPath, action = "correct_value", correctedValue = null, correctionReason = "", baseRevision } = req.body || {};
  if (!validPath(fieldPath) || fieldPath.includes("__proto__") || fieldPath.includes("constructor")) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.INVALID_FIELD_PATH, statusCode: 400, message: "The correction field path is invalid." });
  if (!Number.isInteger(baseRevision) || baseRevision !== result.revision) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.CORRECTION_VERSION_CONFLICT, statusCode: 409, message: "This extraction result was changed by another reviewer. Refresh and try again." });
  const source = result.toObject(); const originalAiValue = getPath(source, fieldPath) ?? null;
  const currentValues = structuredClone(result.currentValues || {});
  const nextValue = action === "mark_verified" ? { value: originalAiValue?.value ?? originalAiValue, status: "verified" } : { value: correctedValue, status: action.replace(/^mark_/, "") };
  setPath(currentValues, fieldPath, nextValue);
  const updated = await DocumentExtractionResult.findOneAndUpdate({ _id: result._id, revision: baseRevision }, { $set: { currentValues }, $inc: { revision: 1 } }, { new: true });
  if (!updated) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.CORRECTION_VERSION_CONFLICT, statusCode: 409, message: "This extraction result was changed by another reviewer." });
  const statusMap = { correct_value: "corrected", mark_verified: "verified", mark_not_present: "not_present", mark_unreadable: "unreadable", mark_not_applicable: "not_applicable" };
  const correction = await DocumentExtractionFieldCorrection.create({ extractionResultId: result._id, documentId: result.documentId, fieldPath, action, originalOcrValue: originalAiValue?.rawValue ?? null, originalAiValue, correctedValue, correctionReason, sourceEvidence: originalAiValue?.evidenceReferences || [], verificationStatus: statusMap[action] || "corrected", baseRevision, resultRevision: updated.revision, correctedBy: req.user._id });
  res.status(201).json({ success: true, result: serializeResult(updated), correction });
});

export const verifyExtractionResult = asyncHandler(async (req, res) => {
  if (![ROLES.ADMIN, ROLES.AUDITOR].includes(req.user.role)) throw new ApiError(403, "You are not authorized to verify extraction results");
  const result = await authorizeResult(req.params.resultId, req.user);
  const baseRevision = req.body?.baseRevision;
  if (!Number.isInteger(baseRevision) || baseRevision !== result.revision) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.CORRECTION_VERSION_CONFLICT, statusCode: 409, message: "This extraction result was changed by another reviewer." });
  const updated = await DocumentExtractionResult.findOneAndUpdate({ _id: result._id, revision: baseRevision }, { $set: { requiresReview: false, status: "completed" }, $inc: { revision: 1 } }, { new: true });
  if (!updated) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.CORRECTION_VERSION_CONFLICT, statusCode: 409, message: "This extraction result was changed by another reviewer." });
  await DocumentExtractionFieldCorrection.create({ extractionResultId: result._id, documentId: result.documentId, fieldPath: "$result", action: "mark_verified", originalAiValue: { requiresReview: result.requiresReview, status: result.status }, correctedValue: { requiresReview: false, status: "completed" }, correctionReason: String(req.body?.reason || "").slice(0, 1000), verificationStatus: "verified", baseRevision, resultRevision: updated.revision, correctedBy: req.user._id });
  const registry = Object.values({ financial: documentRegistryForKind("financial"), legal: documentRegistryForKind("legal"), general: documentRegistryForKind("general") }).find((entry) => entry.modelName === result.documentModel);
  await registry?.Model.updateOne({ _id: result.documentId, latestExtractionResult: result._id }, { $set: { extractionStatus: "completed" } });
  res.json({ success: true, result: serializeResult(updated) });
});

const authorizeJob = async (job, user) => { if (!job) throw new ApiError(404, "Extraction job not found"); await resolveAuthorizedDocument({ accessId: accessIdForDocumentModel(job.documentModel, job.documentId), user }); };
export const getExtractionJob = asyncHandler(async (req, res) => { const job = await DocumentExtractionJob.findOne({ jobId: req.params.jobId }); await authorizeJob(job, req.user); res.json({ success: true, job: serializeExtractionJob(job) }); });
export const retryDocumentExtractionJob = asyncHandler(async (req, res) => { const job = await DocumentExtractionJob.findOne({ jobId: req.params.jobId }); await authorizeJob(job, req.user); const updated = await retryExtractionJob(job); kickDocumentExtractionWorker(); res.status(202).json({ success: true, job: serializeExtractionJob(updated) }); });

const legacyExtractionStarter = (kind) => asyncHandler(async (req, res) => {
  const accessId = `${kind}_${req.params.documentId}`;
  const resolved = await resolveAuthorizedDocument({ accessId, user: req.user });
  if (String(resolved.audit?.auditId) !== String(req.params.auditId)) throw new ApiError(404, "Document not found in this audit");
  const force = bool(req.body?.force ?? req.query?.force);
  if (force && ![ROLES.ADMIN, ROLES.AUDITOR].includes(req.user.role)) throw new ApiError(403, "You are not authorized to force extraction");
  const queued = await enqueueDocumentExtraction({ kind, document: resolved.document, audit: resolved.audit, user: req.user, jobType: "extraction", force, allowNeedsReview: bool(req.body?.allowNeedsReview), allowDeterministicFallback: bool(req.body?.allowDeterministicFallback), requestId: req.requestId });
  if (!queued.reused || queued.job.status === "queued") kickDocumentExtractionWorker();
  res.status(queued.reused && ["completed", "needs_review"].includes(queued.job.status) ? 200 : 202).json({ success: true, reused: queued.reused, jobId: queued.job.jobId, status: queued.job.status, documentAccessId: accessId, extractionVersion: queued.job.extractionVersion, job: serializeExtractionJob(queued.job) });
});

export const startLegacyFinancialDocumentExtraction = legacyExtractionStarter("financial");
export const startLegacyLegalDocumentExtraction = legacyExtractionStarter("legal");
