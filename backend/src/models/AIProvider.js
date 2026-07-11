import mongoose from "mongoose";

export const AI_PROVIDER_NAMES = ["OpenAI", "OpenRouter", "Gemini", "Local"];
export const AI_PROVIDER_KINDS = ["openai", "openrouter", "gemini", "local", "generic"];
export const AI_PROVIDER_TYPES = ["LLM", "OCR", "Hybrid"];
export const AI_PROVIDER_PURPOSES = ["OCR", "Extraction", "Audit Analysis", "Recommendation"];
export const AI_PROVIDER_TASKS = ["document_classification", "document_extraction", "vision_extraction", "extraction_repair"];
export const AI_PROVIDER_TEST_STATUSES = ["Not Tested", "Passed", "Failed"];

const aiProviderUsageLogSchema = new mongoose.Schema(
  {
    event: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ["Passed", "Failed", "Completed", "Fallback"],
      required: true
    },
    message: {
      type: String,
      default: "",
      trim: true
    },
    latencyMs: {
      type: Number,
      default: 0,
      min: 0
    },
    usedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const aiProviderSchema = new mongoose.Schema(
  {
    providerName: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true
    },
    providerType: {
      type: String,
      enum: AI_PROVIDER_TYPES,
      default: "LLM",
      index: true
    },
    providerKind: {
      type: String,
      enum: AI_PROVIDER_KINDS,
      default: "generic",
      index: true
    },
    baseUrl: {
      type: String,
      default: "",
      trim: true
    },
    encryptedApiKey: {
      type: String,
      default: "",
      select: false
    },
    apiKeyIv: {
      type: String,
      default: "",
      select: false
    },
    apiKeyAuthTag: {
      type: String,
      default: "",
      select: false
    },
    apiKeyMask: {
      type: String,
      default: ""
    },
    modelName: {
      type: String,
      required: true,
      trim: true
    },
    purpose: {
      type: String,
      enum: AI_PROVIDER_PURPOSES,
      default: "Extraction",
      index: true
    },
    taskTypes: {
      type: [{ type: String, enum: AI_PROVIDER_TASKS }],
      default: ["document_classification", "document_extraction", "vision_extraction", "extraction_repair"],
      index: true
    },
    taskModels: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    isActive: {
      type: Boolean,
      default: false
    },
    fallbackPriority: {
      type: Number,
      default: 100,
      min: 1,
      index: true
    },
    timeout: {
      type: Number,
      default: 30000,
      min: 1000
    },
    maxRetries: {
      type: Number,
      default: 2,
      min: 0,
      max: 10
    },
    maxTokens: {
      type: Number,
      default: null,
      min: 1,
      max: 200000
    },
    temperature: {
      type: Number,
      default: null,
      min: 0,
      max: 2
    },
    lastUsedAt: {
      type: Date
    },
    lastTestedAt: {
      type: Date
    },
    lastTestStatus: {
      type: String,
      enum: AI_PROVIDER_TEST_STATUSES,
      default: "Not Tested"
    },
    lastTestMessage: {
      type: String,
      default: "",
      trim: true
    },
    lastTaskError: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    usageLogs: {
      type: [aiProviderUsageLogSchema],
      default: []
    },
    settings: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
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

aiProviderSchema.index({ isActive: 1, purpose: 1, fallbackPriority: 1 });
aiProviderSchema.index({ providerKind: 1, isActive: 1 });
aiProviderSchema.index({ taskTypes: 1, isActive: 1, fallbackPriority: 1 });

aiProviderSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.encryptedApiKey;
    delete ret.apiKeyIv;
    delete ret.apiKeyAuthTag;
    ret.maskedApiKey = ret.apiKeyMask || "";
    ret.apiKey = ret.apiKeyMask || "";
    ret.keyConfigured = Boolean(ret.apiKeyMask);
    ret.keyStatus = ret.apiKeyMask ? "configured" : "missing";
    return ret;
  }
});

export const AIProvider = mongoose.model("AIProvider", aiProviderSchema);
