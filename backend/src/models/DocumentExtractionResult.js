import mongoose from "mongoose";
import { DOCUMENT_MODEL_VALUES } from "./DocumentProcessingResult.js";

const validationIssueSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], required: true },
    message: { type: String, required: true, trim: true },
    expectedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    observedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    fieldPaths: { type: [String], default: [] }
  },
  { _id: false }
);

const documentExtractionResultSchema = new mongoose.Schema(
  {
    documentModel: { type: String, enum: DOCUMENT_MODEL_VALUES, required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: "documentModel", index: true },
    auditId: { type: String, default: "", trim: true, index: true },
    processingResultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", required: true, index: true },
    classificationId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentClassification", required: true, index: true },
    schemaType: { type: String, required: true, trim: true },
    schemaVersion: { type: String, required: true, trim: true },
    extractionVersion: { type: String, required: true, trim: true },
    status: { type: String, enum: ["completed", "needs_review", "failed", "legacy"], required: true, index: true },
    extractionMethod: { type: String, enum: ["text_only", "vision_assisted", "vision_primary", "deterministic_fallback", "legacy"], required: true },
    commonFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    lineItems: { type: [mongoose.Schema.Types.Mixed], default: [] },
    specializedFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    customFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    parties: { type: [mongoose.Schema.Types.Mixed], default: [] },
    dates: { type: [mongoose.Schema.Types.Mixed], default: [] },
    amounts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    references: { type: [mongoose.Schema.Types.Mixed], default: [] },
    evidence: { type: [mongoose.Schema.Types.Mixed], default: [] },
    validationIssues: { type: [validationIssueSchema], default: [] },
    confidenceSummary: { type: mongoose.Schema.Types.Mixed, default: {} },
    requiresReview: { type: Boolean, default: false, index: true },
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: "AIProvider", default: null },
    modelId: { type: String, default: "", trim: true },
    promptVersion: { type: String, default: "", trim: true },
    usage: { type: mongoose.Schema.Types.Mixed, default: {} },
    rawResponseDigest: { type: String, default: "", trim: true },
    rawResponsePreview: { type: String, default: "", select: false },
    rawResponseExpiresAt: { type: Date, default: null, select: false },
    currentValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    revision: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

documentExtractionResultSchema.index(
  { documentModel: 1, documentId: 1, processingResultId: 1, extractionVersion: 1 },
  { unique: true }
);
documentExtractionResultSchema.index({ rawResponseExpiresAt: 1 });

export const DocumentExtractionResult = mongoose.model("DocumentExtractionResult", documentExtractionResultSchema);
