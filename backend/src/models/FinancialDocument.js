import mongoose from "mongoose";
import { documentLifecycleFields, removePrivateDocumentFields } from "./schemas/documentLifecycleFields.js";
import { documentExtractionFields } from "./schemas/documentExtractionFields.js";

export const OCR_STATUS_VALUES = ["Pending", "Queued", "Processing", "Completed", "Needs Review", "Failed", "Low Quality"];

const ocrPageSchema = new mongoose.Schema(
  {
    pageNumber: {
      type: Number,
      required: true
    },
    text: {
      type: String,
      default: ""
    },
    confidence: {
      type: Number,
      default: 0
    },
    error: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const financialDocumentSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      index: true,
      trim: true
    },
    documentType: {
      type: String,
      required: true,
      trim: true
    },
    fileName: {
      type: String,
      required: true,
      trim: true
    },
    filePath: {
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
    ...documentLifecycleFields,
    ...documentExtractionFields,
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FinancialDocument",
      default: null
    },
    ocrText: {
      type: String,
      default: ""
    },
    ocrStatus: {
      type: String,
      enum: OCR_STATUS_VALUES,
      default: "Pending"
    },
    ocrConfidence: {
      type: Number,
      default: 0
    },
    ocrProvider: {
      type: String,
      default: ""
    },
    pageCount: {
      type: Number,
      default: 0
    },
    pages: {
      type: [ocrPageSchema],
      default: []
    },
    detectedDocumentType: {
      type: String,
      default: ""
    },
    contentHash: {
      type: String,
      index: true,
      default: ""
    },
    processingError: {
      type: String,
      default: ""
    },
    processedAt: {
      type: Date
    },
    ocrWarnings: {
      type: [String],
      default: []
    },
    extractionSource: {
      type: String,
      enum: ["None", "OCR", "AI", "Fallback", "Manual", "text_only", "vision_assisted", "vision_primary", "deterministic_fallback", "legacy"],
      default: "None"
    },
    providerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AIProvider"
    },
    modelName: {
      type: String,
      default: ""
    },
    promptTemplateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PromptTemplate"
    },
    rawAiResponse: {
      type: String,
      default: ""
    },
    extractionConfidence: {
      type: Number,
      default: 0
    },
    fieldConfidences: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    tokenUsage: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    cost: {
      type: Number,
      default: 0
    },
    fallbackReason: {
      type: String,
      default: ""
    },
    extractedData: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    status: {
      type: String,
      default: "Uploaded"
    }
  },
  {
    timestamps: true,
    toJSON: { transform: removePrivateDocumentFields },
    toObject: { transform: removePrivateDocumentFields }
  }
);

financialDocumentSchema.index({ auditId: 1, sha256: 1 });

export const FinancialDocument = mongoose.model("FinancialDocument", financialDocumentSchema);
