import mongoose from "mongoose";

export const SCAN_STATUS_VALUES = ["pending", "clean", "infected", "failed", "not_configured"];
export const PROCESSING_STATUS_VALUES = [
  "uploaded",
  "queued",
  "processing",
  "completed",
  "needs_review",
  "failed"
];

export const documentLifecycleFields = {
  storageKey: { type: String, default: "", trim: true },
  originalFileName: { type: String, default: "", trim: true },
  storedFileName: { type: String, default: "", trim: true },
  detectedMimeType: { type: String, default: "", trim: true },
  originalMimeType: { type: String, default: "", trim: true },
  extension: { type: String, default: "", trim: true, lowercase: true },
  sizeBytes: { type: Number, default: 0, min: 0 },
  sha256: { type: String, default: "", trim: true, lowercase: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  uploadedAt: { type: Date, default: null },
  scanStatus: { type: String, enum: SCAN_STATUS_VALUES, default: "not_configured" },
  processingStatus: { type: String, enum: PROCESSING_STATUS_VALUES, default: "uploaded" },
  processingVersion: { type: String, default: "v2", trim: true },
  isDuplicate: { type: Boolean, default: false },
  failureCode: { type: String, default: "", trim: true },
  failureMessage: { type: String, default: "", trim: true },
  processingStrategy: { type: String, default: "", trim: true },
  qualityScore: { type: Number, default: 0, min: 0, max: 1 },
  requiresReview: { type: Boolean, default: false },
  detectedLanguage: { type: String, default: "", trim: true },
  latestProcessingResult: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingResult", default: null },
  currentProcessingJob: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentProcessingJob", default: null }
};

export const removePrivateDocumentFields = (_document, value) => {
  delete value.filePath;
  delete value.path;
  delete value.storageKey;
  delete value.storedFileName;
  delete value.filename;
  return value;
};
