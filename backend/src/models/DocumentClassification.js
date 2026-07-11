import mongoose from "mongoose";
import { DOCUMENT_MODEL_VALUES } from "./DocumentProcessingResult.js";

const alternativeSchema = new mongoose.Schema({ documentType: { type: String, required: true }, confidence: { type: Number, min: 0, max: 1, required: true } }, { _id: false });

const documentClassificationSchema = new mongoose.Schema(
  {
    documentModel: { type: String, enum: DOCUMENT_MODEL_VALUES, required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: "documentModel", index: true },
    processingResultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", required: true, index: true },
    auditId: { type: String, default: "", trim: true, index: true },
    classificationVersion: { type: String, default: "classification-v2", required: true },
    documentFamily: { type: String, required: true, trim: true },
    documentType: { type: String, required: true, trim: true },
    documentSubtype: { type: String, default: "", trim: true },
    confidence: { type: Number, min: 0, max: 1, required: true },
    alternatives: { type: [alternativeSchema], default: [] },
    signals: { type: [String], default: [] },
    source: { type: String, enum: ["heuristic", "ai", "hybrid", "manual"], required: true },
    requiresReview: { type: Boolean, default: false },
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: "AIProvider", default: null },
    modelId: { type: String, default: "", trim: true },
    promptVersion: { type: String, default: "", trim: true },
    usage: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

documentClassificationSchema.index(
  { documentModel: 1, documentId: 1, processingResultId: 1, classificationVersion: 1 },
  { unique: true }
);

export const DocumentClassification = mongoose.model("DocumentClassification", documentClassificationSchema);
