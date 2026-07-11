import mongoose from "mongoose";

export const DOCUMENT_MODEL_VALUES = ["FinancialDocument", "LegalDocument", "Document"];
export const PROCESSING_RESULT_STATUS_VALUES = ["processing", "completed", "needs_review", "failed", "legacy"];

const messageSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    pageNumber: { type: Number, default: null }
  },
  { _id: false }
);

const documentProcessingResultSchema = new mongoose.Schema(
  {
    documentModel: { type: String, enum: DOCUMENT_MODEL_VALUES, required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true, refPath: "documentModel" },
    auditId: { type: String, default: "", trim: true, index: true },
    processingVersion: { type: String, required: true, trim: true },
    schemaVersion: { type: String, required: true, trim: true },
    status: { type: String, enum: PROCESSING_RESULT_STATUS_VALUES, required: true },
    processorType: { type: String, required: true, trim: true },
    processingStrategy: { type: String, required: true, trim: true },
    evidenceType: { type: String, default: "physical_page_coordinates", trim: true },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    attemptCount: { type: Number, default: 0, min: 0 },
    overallConfidence: { type: Number, default: 0, min: 0, max: 1 },
    confidenceSource: { type: String, default: "fallback", trim: true },
    qualityScore: { type: Number, default: 0, min: 0, max: 1 },
    requiresReview: { type: Boolean, default: false },
    detectedLanguage: { type: String, default: "", trim: true },
    pageCount: { type: Number, default: 0, min: 0 },
    plainText: { type: String, default: "" },
    warnings: { type: [messageSchema], default: [] },
    errors: { type: [messageSchema], default: [] },
    processorMetadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ocrEngine: { type: String, default: "", trim: true },
    ocrEngineVersion: { type: String, default: "", trim: true }
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

documentProcessingResultSchema.index(
  { documentModel: 1, documentId: 1, processingVersion: 1 },
  { unique: true }
);
documentProcessingResultSchema.index({ auditId: 1, createdAt: -1 });

export const DocumentProcessingResult = mongoose.model("DocumentProcessingResult", documentProcessingResultSchema);
