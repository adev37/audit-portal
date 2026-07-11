import mongoose from "mongoose";

export const LEGAL_RISK_LEVELS = ["Low", "Medium", "High", "Critical"];

const legalFindingSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      index: true,
      trim: true
    },
    issueType: {
      type: String,
      required: true,
      trim: true
    },
    documentName: {
      type: String,
      default: "",
      trim: true
    },
    extractedValue: {
      type: String,
      default: "",
      trim: true
    },
    expectedValue: {
      type: String,
      default: "",
      trim: true
    },
    reason: {
      type: String,
      default: "",
      trim: true
    },
    riskLevel: {
      type: String,
      enum: LEGAL_RISK_LEVELS,
      default: "Low"
    },
    severity: {
      type: String,
      enum: LEGAL_RISK_LEVELS,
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

legalFindingSchema.pre("validate", function syncSeverity(next) {
  if (this.severity && !this.isModified("riskLevel")) {
    this.riskLevel = this.severity;
  }

  if (this.riskLevel && !this.isModified("severity")) {
    this.severity = this.riskLevel;
  }

  next();
});

legalFindingSchema.index({ riskLevel: 1 });
legalFindingSchema.index({ severity: 1 });
legalFindingSchema.index({ status: 1 });
legalFindingSchema.index({ category: 1 });
legalFindingSchema.index({ policyId: 1 });
legalFindingSchema.index({ createdAt: -1 });

export const LegalFinding = mongoose.model("LegalFinding", legalFindingSchema);
