import mongoose from "mongoose";

export const FINANCIAL_RISK_LEVELS = ["Low", "Medium", "High", "Critical"];

const financialFindingSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      index: true,
      trim: true
    },
    findingType: {
      type: String,
      required: true,
      trim: true
    },
    category: {
      type: String,
      required: true,
      trim: true
    },
    claimedValue: {
      type: Number,
      default: 0
    },
    verifiedValue: {
      type: Number,
      default: 0
    },
    difference: {
      type: Number,
      default: 0
    },
    reason: {
      type: String,
      default: "",
      trim: true
    },
    riskLevel: {
      type: String,
      enum: FINANCIAL_RISK_LEVELS,
      default: "Low"
    },
    severity: {
      type: String,
      enum: FINANCIAL_RISK_LEVELS,
      default: "Low"
    },
    recommendation: {
      type: String,
      default: "",
      trim: true
    },
    recoverySuggested: {
      type: Number,
      default: 0
    },
    aiExplanation: {
      type: String,
      default: "",
      trim: true
    },
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Policy"
    },
    policyName: {
      type: String,
      default: "",
      trim: true
    },
    policySnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    ruleCode: {
      type: String,
      default: "",
      trim: true,
      index: true
    },
    sourceSection: {
      type: String,
      default: "",
      trim: true
    },
    sourceRowId: {
      type: String,
      default: "",
      trim: true
    },
    sourceRowIndex: {
      type: Number
    },
    sourceMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    sourceDocument: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FinancialDocument"
    },
    sourceDocumentMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    generatedAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    status: {
      type: String,
      default: "Open"
    }
  },
  { timestamps: true }
);

financialFindingSchema.pre("validate", function calculateDifference(next) {
  if (this.severity && !this.isModified("riskLevel")) {
    this.riskLevel = this.severity;
  }

  if (this.riskLevel && !this.isModified("severity")) {
    this.severity = this.riskLevel;
  }

  if (
    (this.difference === undefined || this.difference === null) &&
    (this.isModified("claimedValue") || this.isModified("verifiedValue"))
  ) {
    this.difference = Number(this.claimedValue || 0) - Number(this.verifiedValue || 0);
  }

  next();
});

financialFindingSchema.index({ riskLevel: 1 });
financialFindingSchema.index({ severity: 1 });
financialFindingSchema.index({ status: 1 });
financialFindingSchema.index({ category: 1 });
financialFindingSchema.index({ policyId: 1 });
financialFindingSchema.index({ createdAt: -1 });

export const FinancialFinding = mongoose.model("FinancialFinding", financialFindingSchema);
