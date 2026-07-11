import mongoose from "mongoose";
import { Counter } from "./Counter.js";
import { AUDIT_STATUS_VALUES } from "../utils/auditStatus.js";

export const FINANCIAL_AUDIT_STATUSES = [
  "Draft",
  "Documents Uploaded",
  "Extracted",
  "Review Completed",
  "Rules Compared",
  "Report Generated"
];
export const FINANCIAL_FINAL_STATUSES = [
  "Clean",
  "Objection Found",
  "High Risk",
  "Insufficient Documents"
];

const defaultExtractedData = () => ({
  expenseStatementEntries: [],
  hotelDetails: [],
  fuelDetails: [],
  tollDetails: [],
  invoiceDetails: []
});

const financialAuditSchema = new mongoose.Schema(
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
    employeeName: {
      type: String,
      required: true,
      trim: true
    },
    department: {
      type: String,
      required: true,
      trim: true
    },
    claimMonth: {
      type: String,
      required: true,
      trim: true
    },
    auditType: {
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
    totalClaimedAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    totalVerifiedAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    totalObjectionableAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    riskScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    finalStatus: {
      type: String,
      enum: FINANCIAL_FINAL_STATUSES,
      default: "Clean"
    },
    extractedData: {
      type: mongoose.Schema.Types.Mixed,
      default: defaultExtractedData
    },
    reviewCompleted: {
      type: Boolean,
      default: false
    },
    archivedAt: {
      type: Date,
      default: null
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  { timestamps: true }
);

financialAuditSchema.pre("validate", async function assignAuditId(next) {
  if (this.auditId) return next();

  const counter = await Counter.findOneAndUpdate(
    { key: "financialAudit" },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  this.auditId = `FIN-${String(counter.value).padStart(6, "0")}`;
  next();
});

financialAuditSchema.index({ status: 1, createdAt: -1 });
financialAuditSchema.index({ finalStatus: 1, createdAt: -1 });
financialAuditSchema.index({ archivedAt: 1, createdAt: -1 });
financialAuditSchema.index({ employeeName: 1 });
financialAuditSchema.index({ department: 1 });
financialAuditSchema.index({ auditType: 1 });
financialAuditSchema.index({ companyName: 1 });

export const FinancialAudit = mongoose.model("FinancialAudit", financialAuditSchema);
