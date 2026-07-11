import crypto from "crypto";
import mongoose from "mongoose";
import { DOCUMENT_MODEL_VALUES } from "./DocumentProcessingResult.js";

export const EXTRACTION_JOB_STATUS_VALUES = ["queued", "processing", "completed", "needs_review", "failed", "cancelled"];
export const EXTRACTION_JOB_STAGE_VALUES = ["queued", "classifying", "selecting_schema", "extracting", "validating", "normalizing", "linking_evidence", "saving", "completed", "needs_review", "failed"];

const documentExtractionJobSchema = new mongoose.Schema(
  {
    jobId: { type: String, unique: true, index: true, default: () => crypto.randomUUID() },
    jobType: { type: String, enum: ["classification", "extraction"], default: "extraction", index: true },
    documentModel: { type: String, enum: DOCUMENT_MODEL_VALUES, required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: "documentModel", index: true },
    auditId: { type: String, default: "", trim: true, index: true },
    processingResultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", required: true, index: true },
    status: { type: String, enum: EXTRACTION_JOB_STATUS_VALUES, default: "queued", index: true },
    stage: { type: String, enum: EXTRACTION_JOB_STAGE_VALUES, default: "queued" },
    attempt: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    lockedAt: { type: Date, default: null },
    lockedBy: { type: String, default: "", trim: true },
    activeKey: { type: String, trim: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    extractionVersion: { type: String, required: true, trim: true },
    baseExtractionVersion: { type: String, required: true, trim: true },
    classificationVersion: { type: String, default: "classification-v2", trim: true },
    schemaVersion: { type: String, default: "1.0", trim: true },
    modelId: { type: String, default: "", trim: true },
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: "AIProvider", default: null },
    promptVersion: { type: String, default: "", trim: true },
    classificationId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentClassification", default: null },
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentExtractionResult", default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestId: { type: String, default: "", trim: true, maxlength: 100 },
    allowNeedsReview: { type: Boolean, default: false },
    allowDeterministicFallback: { type: Boolean, default: false },
    force: { type: Boolean, default: false },
    usage: { type: mongoose.Schema.Types.Mixed, default: {} },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    errorCode: { type: String, default: "", trim: true },
    errorMessage: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

documentExtractionJobSchema.index({ activeKey: 1 }, { unique: true, sparse: true });
documentExtractionJobSchema.index({ status: 1, createdAt: 1 });
documentExtractionJobSchema.index({ documentModel: 1, documentId: 1, processingResultId: 1, jobType: 1, createdAt: -1 });

export const DocumentExtractionJob = mongoose.model("DocumentExtractionJob", documentExtractionJobSchema);
