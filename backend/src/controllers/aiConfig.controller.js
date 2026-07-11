import { AIProvider } from "../models/AIProvider.js";
import { PromptTemplate } from "../models/PromptTemplate.js";
import { sanitizeLogMessage } from "../config/env.js";
import { encryptSecret } from "../utils/secretCrypto.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  inferProviderKind,
  joinUrl,
  providerEndpoint,
  providerSafeStatus,
  resolveProviderApiKey,
  testOpenAICompatibleProvider,
  validateProviderPayload
} from "../services/aiProviderGateway.service.js";

const providerFields = [
  "providerName",
  "providerKind",
  "providerType",
  "baseUrl",
  "modelName",
  "purpose",
  "taskTypes",
  "taskModels",
  "isActive",
  "fallbackPriority",
  "timeout",
  "maxRetries",
  "maxTokens",
  "temperature",
  "settings"
];
const promptFields = ["name", "auditCategory", "templateType", "promptText", "version", "isActive"];
const numericProviderFields = new Set(["fallbackPriority", "timeout", "maxRetries", "maxTokens", "temperature"]);
const nullableNumericProviderFields = new Set(["maxTokens", "temperature"]);

const pickFields = (body, fields) =>
  fields.reduce((payload, field) => {
    if (body[field] !== undefined) {
      payload[field] =
        numericProviderFields.has(field) && !(nullableNumericProviderFields.has(field) && body[field] === null)
          ? Number(body[field])
          : body[field];
    }
    return payload;
  }, {});

const providerResponse = (provider) => ({
  ...provider.toJSON(),
  ...providerSafeStatus(provider)
});

const providerKindLabel = (provider = {}) => inferProviderKind(provider);

const resolveTestUrl = ({ provider, apiKey }) => {
  const configuredUrl = providerEndpoint(provider);
  const kind = providerKindLabel(provider);

  if (kind === "openai") {
    if (!configuredUrl) return "https://api.openai.com/v1/models";
    if (/\/models\/?$/i.test(configuredUrl)) return configuredUrl;
    if (/\/chat\/completions\/?$/i.test(configuredUrl)) {
      return configuredUrl.replace(/\/chat\/completions\/?$/i, "/models");
    }
    return joinUrl(configuredUrl, "models");
  }

  if (kind === "gemini") {
    return configuredUrl || `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
  }

  return configuredUrl;
};

const testProviderConnection = async ({ provider, apiKey }) => {
  const kind = providerKindLabel(provider);
  const isLocal = kind === "local";

  if (kind === "openrouter" || kind === "openai") {
    return testOpenAICompatibleProvider({ provider, apiKey });
  }

  if (!isLocal && (kind === "gemini") && !apiKey) {
    throw new Error(`${provider.providerName} API key is not configured`);
  }

  const url = resolveTestUrl({ provider, apiKey });
  if (!url) {
    if (isLocal) return "Local provider is configured without an HTTP endpoint.";
    throw new Error("Base URL is required to test this provider");
  }

  const headers = {};
  if (apiKey && !kind.includes("gemini")) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetch(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(Number(provider.timeout || 30000))
  });

  if (!response.ok) {
    throw new Error(`Connection failed with HTTP ${response.status}`);
  }

  return { status: "Passed", reason: "ok", message: `Connection passed with HTTP ${response.status}` };
};

const withEncryptedApiKey = (body) => {
  const payload = validateProviderPayload(pickFields(body, providerFields));

  if (payload.providerKind === "openrouter" && body.apiKey && !/^sk-or-/i.test(body.apiKey)) {
    throw new ApiError(400, "OpenRouter API key is not valid for this provider");
  }

  if (body.apiKey) {
    const encrypted = encryptSecret(body.apiKey);
    payload.encryptedApiKey = encrypted.encryptedValue;
    payload.apiKeyIv = encrypted.iv;
    payload.apiKeyAuthTag = encrypted.authTag;
    payload.apiKeyMask = encrypted.mask;
  }

  return payload;
};

export const listAIProviders = asyncHandler(async (req, res) => {
  const providers = await AIProvider.find({})
    .select("+encryptedApiKey +apiKeyIv +apiKeyAuthTag")
    .sort({ fallbackPriority: 1, providerName: 1 });

  res.json({
    success: true,
    providers: providers.map(providerResponse)
  });
});

export const createAIProvider = asyncHandler(async (req, res) => {
  const { providerName, modelName } = req.body;

  if (!providerName || !modelName) {
    throw new ApiError(400, "Provider name and model name are required");
  }

  const existingProvider = await AIProvider.findOne({ providerName });
  if (existingProvider) {
    throw new ApiError(409, "Provider is already configured");
  }

  const provider = await AIProvider.create({
    ...withEncryptedApiKey(req.body),
    createdBy: req.user._id,
    updatedBy: req.user._id
  });

  res.status(201).json({
    success: true,
    provider: providerResponse(provider)
  });
});

export const updateAIProvider = asyncHandler(async (req, res) => {
  const provider = await AIProvider.findByIdAndUpdate(
    req.params.id,
    {
      ...withEncryptedApiKey(req.body),
      updatedBy: req.user._id
    },
    { new: true, runValidators: true }
  );

  if (!provider) {
    throw new ApiError(404, "AI provider not found");
  }

  res.json({
    success: true,
    provider: providerResponse(provider)
  });
});

export const toggleAIProvider = asyncHandler(async (req, res) => {
  const provider = await AIProvider.findByIdAndUpdate(
    req.params.id,
    {
      isActive: Boolean(req.body.isActive),
      updatedBy: req.user._id
    },
    { new: true, runValidators: true }
  );

  if (!provider) {
    throw new ApiError(404, "AI provider not found");
  }

  res.json({
    success: true,
    provider: providerResponse(provider)
  });
});

export const testAIProvider = asyncHandler(async (req, res) => {
  const provider = await AIProvider.findById(req.params.id).select("+encryptedApiKey +apiKeyIv +apiKeyAuthTag");

  if (!provider) {
    throw new ApiError(404, "AI provider not found");
  }

  const startedAt = Date.now();
  let status = "Passed";
  let message = "";

  try {
    const resolvedKey = resolveProviderApiKey(provider);
    if (resolvedKey.keyStatus === "reentry_required") {
      status = "Failed";
      message = "Stored provider key must be re-entered";
    } else {
      const result = await testProviderConnection({ provider, apiKey: resolvedKey.apiKey });
      status = result.status || status;
      message = result.message || "Connection test completed";
    }
  } catch (error) {
    status = "Failed";
    message = sanitizeLogMessage(error.message || "Connection test failed");
  }

  provider.lastTestedAt = new Date();
  provider.lastTestStatus = status;
  provider.lastTestMessage = message;
  provider.updatedBy = req.user._id;
  provider.usageLogs = [
    ...(provider.usageLogs || []),
    {
      event: "Test Connection",
      status,
      message,
      latencyMs: Date.now() - startedAt,
      usedAt: new Date()
    }
  ].slice(-25);

  await provider.save();

  res.json({
    success: status === "Passed",
    provider: providerResponse(provider),
    test: {
      status,
      message,
      latencyMs: Date.now() - startedAt
    }
  });
});

export const deleteAIProvider = asyncHandler(async (req, res) => {
  const provider = await AIProvider.findByIdAndDelete(req.params.id);

  if (!provider) {
    throw new ApiError(404, "AI provider not found");
  }

  res.json({
    success: true,
    message: "AI provider deleted"
  });
});

export const listPromptTemplates = asyncHandler(async (req, res) => {
  const { auditCategory, templateType, isActive } = req.query;
  const filter = {};

  if (auditCategory) filter.auditCategory = auditCategory;
  if (templateType) filter.templateType = templateType;
  if (isActive !== undefined) filter.isActive = isActive === "true";

  const promptTemplates = await PromptTemplate.find(filter).sort({
    auditCategory: 1,
    templateType: 1,
    name: 1
  });

  res.json({
    success: true,
    promptTemplates
  });
});

export const createPromptTemplate = asyncHandler(async (req, res) => {
  const { name, auditCategory, templateType, promptText, version = "1.0" } = req.body;

  if (!name || !auditCategory || !templateType || !promptText) {
    throw new ApiError(400, "Name, audit category, template type, and prompt text are required");
  }

  const existingTemplate = await PromptTemplate.findOne({ name, auditCategory, templateType, version });
  if (existingTemplate) {
    throw new ApiError(409, "Prompt template already exists for this category and type");
  }

  const promptTemplate = await PromptTemplate.create({
    ...pickFields(req.body, promptFields),
    createdBy: req.user._id,
    updatedBy: req.user._id
  });

  res.status(201).json({
    success: true,
    promptTemplate
  });
});

export const updatePromptTemplate = asyncHandler(async (req, res) => {
  const promptTemplate = await PromptTemplate.findByIdAndUpdate(
    req.params.id,
    {
      ...pickFields(req.body, promptFields),
      updatedBy: req.user._id
    },
    { new: true, runValidators: true }
  );

  if (!promptTemplate) {
    throw new ApiError(404, "Prompt template not found");
  }

  res.json({
    success: true,
    promptTemplate
  });
});
