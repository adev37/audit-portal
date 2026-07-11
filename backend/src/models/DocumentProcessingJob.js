import crypto from "crypto";
import mongoose from "mongoose";
import { DOCUMENT_MODEL_VALUES } from "./DocumentProcessingResult.js";

export const PROCESSING_JOB_STATUS_VALUES = ["queued", "processing", "completed", "failed", "cancelled"];
export const PROCESSING_STAGE_VALUES = [
  "queued",
  "analyzing",
  "extracting_native_text",
  "rendering_pages",
  "running_ocr",
  "parsing_office_document",
  "saving_result",
  "completed",
  "needs_review",
  "failed"
];

const documentProcessingJobSchema = new mongoose.Schema(
  {
    jobId: { type: String, unique: true, index: true, default: () => crypto.randomUUID() },
    documentModel: { type: String, enum: DOCUMENT_MODEL_VALUES, required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true, refPath: "documentModel" },
    auditId: { type: String, default: "", trim: true, index: true },
    jobType: { type: String, enum: ["ocr"], default: "ocr" },
    status: { type: String, enum: PROCESSING_JOB_STATUS_VALUES, default: "queued", index: true },
    stage: { type: String, enum: PROCESSING_STAGE_VALUES, default: "queued" },
    attempt: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    lockedAt: { type: Date, default: null },
    lockedBy: { type: String, default: "", trim: true },
    activeKey: { type: String, trim: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    processingVersion: { type: String, required: true, trim: true },
    baseProcessingVersion: { type: String, required: true, trim: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    requestId: { type: String, default: "", trim: true, maxlength: 100 },
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    errorCode: { type: String, default: "", trim: true },
    errorMessage: { type: String, default: "", trim: true },
    force: { type: Boolean, default: false }
  },
  { timestamps: true }
);

documentProcessingJobSchema.index({ activeKey: 1 }, { unique: true, sparse: true });
documentProcessingJobSchema.index({ status: 1, createdAt: 1 });
documentProcessingJobSchema.index({ documentModel: 1, documentId: 1, createdAt: -1 });

export const DocumentProcessingJob = mongoose.model("DocumentProcessingJob", documentProcessingJobSchema);
