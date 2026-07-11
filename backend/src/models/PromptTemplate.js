import mongoose from "mongoose";
import { AUDIT_CATEGORIES } from "./Policy.js";

export const PROMPT_TEMPLATE_TYPES = [
  "Financial Extraction",
  "Legal Extraction",
  "Financial Rule Explanation",
  "Legal Rule Explanation",
  "Report Recommendation",
  "OCR",
  "Extraction",
  "Rule Check",
  "Report",
  "Document Classification",
  "Document Extraction",
  "Extraction Repair"
];

const promptTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    auditCategory: {
      type: String,
      enum: AUDIT_CATEGORIES,
      required: true,
      index: true
    },
    templateType: {
      type: String,
      enum: PROMPT_TEMPLATE_TYPES,
      required: true,
      index: true
    },
    promptText: {
      type: String,
      required: true,
      trim: true
    },
    version: {
      type: String,
      default: "1.0",
      required: true,
      trim: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    }
  },
  { timestamps: true }
);

promptTemplateSchema.index({ name: 1, auditCategory: 1, templateType: 1, version: 1 }, { unique: true });

export const PromptTemplate = mongoose.model("PromptTemplate", promptTemplateSchema);
