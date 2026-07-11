import mongoose from "mongoose";
import { documentLifecycleFields, removePrivateDocumentFields } from "./schemas/documentLifecycleFields.js";
import { documentExtractionFields } from "./schemas/documentExtractionFields.js";

const documentSchema = new mongoose.Schema(
  {
    originalName: {
      type: String,
      required: true
    },
    filename: {
      type: String,
      default: ""
    },
    path: {
      type: String,
      default: ""
    },
    mimeType: {
      type: String,
      required: true
    },
    size: {
      type: Number,
      required: true
    },
    fileName: { type: String, default: "", trim: true },
    filePath: { type: String, default: "" },
    ...documentLifecycleFields,
    ...documentExtractionFields,
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      default: null
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    documentType: {
      type: String,
      default: "Audit Evidence"
    },
    ocrText: { type: String, default: "" },
    ocrStatus: { type: String, enum: ["Pending", "Queued", "Processing", "Completed", "Needs Review", "Failed", "Low Quality"], default: "Pending" },
    ocrConfidence: { type: Number, default: 0, min: 0, max: 1 },
    ocrProvider: { type: String, default: "" },
    pageCount: { type: Number, default: 0, min: 0 },
    pages: { type: [mongoose.Schema.Types.Mixed], default: [] },
    ocrWarnings: { type: [String], default: [] },
    processingError: { type: String, default: "" },
    processedAt: { type: Date, default: null },
    status: { type: String, default: "Uploaded" }
  },
  {
    timestamps: true,
    toJSON: { transform: removePrivateDocumentFields },
    toObject: { transform: removePrivateDocumentFields }
  }
);

documentSchema.index({ uploadedBy: 1, sha256: 1 });

export const Document = mongoose.model("Document", documentSchema);
