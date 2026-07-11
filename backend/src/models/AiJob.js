import mongoose from "mongoose";
import { Counter } from "./Counter.js";

export const AI_JOB_AUDIT_CATEGORIES = ["Financial", "Legal"];
export const AI_JOB_AGENTS = ["OCR Agent", "AI Extraction Agent", "Rule Check Agent", "Report Agent"];
export const AI_JOB_STATUSES = ["Pending", "Running", "Completed", "Failed"];

const aiJobLogSchema = new mongoose.Schema(
  {
    message: {
      type: String,
      required: true,
      trim: true
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const aiJobSchema = new mongoose.Schema(
  {
    jobId: {
      type: String,
      unique: true,
      index: true
    },
    auditCategory: {
      type: String,
      enum: AI_JOB_AUDIT_CATEGORIES,
      required: true
    },
    auditId: {
      type: String,
      required: true,
      index: true,
      trim: true
    },
    agentName: {
      type: String,
      enum: AI_JOB_AGENTS,
      required: true
    },
    status: {
      type: String,
      enum: AI_JOB_STATUSES,
      default: "Pending"
    },
    startedAt: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    },
    logs: {
      type: [aiJobLogSchema],
      default: []
    },
    error: {
      type: String,
      default: "",
      trim: true
    }
  },
  { timestamps: true }
);

aiJobSchema.pre("validate", async function assignJobId(next) {
  if (this.jobId) return next();

  const counter = await Counter.findOneAndUpdate(
    { key: "aiJob" },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  this.jobId = `AIJ-${String(counter.value).padStart(6, "0")}`;
  next();
});

export const AiJob = mongoose.model("AiJob", aiJobSchema);
