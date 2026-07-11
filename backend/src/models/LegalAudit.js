import mongoose from "mongoose";
import { Counter } from "./Counter.js";
import { AUDIT_STATUS_VALUES } from "../utils/auditStatus.js";

export const LEGAL_AUDIT_TYPES = [
  "Contract Audit",
  "License Audit",
  "Compliance Audit",
  "Legal Notice Audit",
  "Vendor Agreement Audit",
  "Employee Document Audit",
  "Data Privacy / DPDP Audit"
];

export const LEGAL_AUDIT_STATUSES = [
  "Draft",
  "Documents Uploaded",
  "Extracted",
  "Review Completed",
  "Rules Compared",
  "Report Generated"
];
export const LEGAL_FINAL_STATUSES = ["Clean", "Objection Found", "High Risk", "Insufficient Documents"];

const defaultLegalExtractedData = () => ({
  contractDetails: [],
  clauseReview: [],
  licenseDetails: [],
  complianceDetails: [],
  litigationNotice: []
});

const legalAuditSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      unique: true,
      index: true
    },
    companyName: {
      type: String,
      required: true,
      trim: true
    },
    branch: {
      type: String,
      required: true,
      trim: true
    },
    department: {
      type: String,
      required: true,
      trim: true
    },
    legalAuditType: {
      type: String,
      enum: LEGAL_AUDIT_TYPES,
      required: true
    },
    responsiblePerson: {
      type: String,
      required: true,
      trim: true
    },
    period: {
      type: String,
      required: true,
      trim: true
    },
    remarks: {
      type: String,
      default: "",
      trim: true
    },
    status: {
      type: String,
      enum: AUDIT_STATUS_VALUES,
      default: "Draft"
    },
    riskScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    finalStatus: {
      type: String,
      enum: LEGAL_FINAL_STATUSES,
      default: "Clean"
    },
    extractedData: {
      type: mongoose.Schema.Types.Mixed,
      default: defaultLegalExtractedData
    },
    reviewCompleted: {
      type: Boolean,
      default: false
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  { timestamps: true }
);

legalAuditSchema.pre("validate", async function assignAuditId(next) {
  if (this.auditId) return next();

  const counter = await Counter.findOneAndUpdate(
    { key: "legalAudit" },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  this.auditId = `LEG-${String(counter.value).padStart(6, "0")}`;
  next();
});

legalAuditSchema.index({ status: 1, createdAt: -1 });
legalAuditSchema.index({ finalStatus: 1, createdAt: -1 });
legalAuditSchema.index({ responsiblePerson: 1 });
legalAuditSchema.index({ department: 1 });
legalAuditSchema.index({ legalAuditType: 1 });
legalAuditSchema.index({ companyName: 1 });

export const LegalAudit = mongoose.model("LegalAudit", legalAuditSchema);
