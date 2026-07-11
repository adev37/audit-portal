import mongoose from "mongoose";

const boundingBoxSchema = new mongoose.Schema(
  {
    x: { type: Number, min: 0, required: true },
    y: { type: Number, min: 0, required: true },
    width: { type: Number, min: 0, required: true },
    height: { type: Number, min: 0, required: true }
  },
  { _id: false }
);

const evidenceSchema = new mongoose.Schema(
  {
    type: { type: String, default: "text", trim: true },
    text: { type: String, required: true },
    confidence: { type: Number, min: 0, max: 1, required: true },
    confidenceSource: { type: String, required: true, trim: true },
    boundingBox: { type: boundingBoxSchema, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { _id: false }
);

const qualityIssueSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], required: true },
    message: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const documentProcessingPageSchema = new mongoose.Schema(
  {
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    pageNumber: { type: Number, min: 1, required: true },
    width: { type: Number, min: 0, default: 0 },
    height: { type: Number, min: 0, default: 0 },
    rotation: { type: Number, default: 0 },
    strategy: { type: String, enum: ["native_text", "ocr", "hybrid", "empty", "failed", "logical_structure"], required: true },
    text: { type: String, default: "" },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    confidenceSource: { type: String, default: "fallback", trim: true },
    qualityScore: { type: Number, min: 0, max: 1, default: 0 },
    qualityIssues: { type: [qualityIssueSchema], default: [] },
    blocks: { type: [evidenceSchema], default: [] },
    words: { type: [evidenceSchema], default: [] },
    preprocessing: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

documentProcessingPageSchema.index({ resultId: 1, pageNumber: 1 }, { unique: true });

export const DocumentProcessingPage = mongoose.model("DocumentProcessingPage", documentProcessingPageSchema);
