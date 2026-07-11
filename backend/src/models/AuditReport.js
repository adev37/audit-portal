import mongoose from "mongoose";
import { AUDIT_STATUS_VALUES } from "../utils/auditStatus.js";

export const AUDIT_TYPES = {
  FINANCIAL: "Financial",
  LEGAL: "Legal"
};

const auditReportSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: Object.values(AUDIT_TYPES),
      required: true
    },
    department: {
      type: String,
      required: true
    },
    status: {
      type: String,
      enum: AUDIT_STATUS_VALUES,
      default: "Draft"
    },
    riskRating: {
      type: String,
      enum: ["Low", "Medium", "High", "Critical"],
      default: "Medium"
    },
    period: {
      type: String,
      default: "FY 2025-26"
    },
    summary: {
      type: String,
      default: ""
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    }
  },
  { timestamps: true }
);

export const AuditReport = mongoose.model("AuditReport", auditReportSchema);
