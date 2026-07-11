import mongoose from "mongoose";
import { AUDIT_TYPES } from "./AuditReport.js";

const objectionableItemSchema = new mongoose.Schema(
  {
    referenceNo: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: Object.values(AUDIT_TYPES),
      required: true
    },
    source: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    severity: {
      type: String,
      enum: ["Low", "Medium", "High", "Critical"],
      default: "Medium"
    },
    amount: {
      type: Number,
      default: 0
    },
    owner: {
      type: String,
      default: "Unassigned"
    },
    status: {
      type: String,
      default: "Generated"
    },
    report: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AuditReport"
    }
  },
  { timestamps: true }
);

export const ObjectionableItem = mongoose.model("ObjectionableItem", objectionableItemSchema);
