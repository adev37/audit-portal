import mongoose from "mongoose";

export const AUDIT_CATEGORIES = ["Financial", "Legal"];

const policySchema = new mongoose.Schema(
  {
    policyName: {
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
    ruleType: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    conditions: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    limits: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    }
  },
  { timestamps: true }
);

policySchema.index({ policyName: 1, auditCategory: 1 }, { unique: true });
policySchema.index({ isActive: 1 });
policySchema.index({ createdAt: -1 });

export const Policy = mongoose.model("Policy", policySchema);
