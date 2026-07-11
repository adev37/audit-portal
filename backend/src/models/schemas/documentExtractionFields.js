import mongoose from "mongoose";

export const EXTRACTION_STATUS_VALUES = ["pending", "queued", "processing", "completed", "needs_review", "failed"];

export const documentExtractionFields = {
  extractionStatus: { type: String, enum: EXTRACTION_STATUS_VALUES, default: "pending", index: true },
  extractionVersion: { type: String, default: "", trim: true },
  latestClassification: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentClassification", default: null },
  latestExtractionResult: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentExtractionResult", default: null },
  currentExtractionJob: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentExtractionJob", default: null },
  extractionFailureCode: { type: String, default: "", trim: true },
  extractionFailureMessage: { type: String, default: "", trim: true }
};
