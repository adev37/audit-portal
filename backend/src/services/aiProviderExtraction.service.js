import { AIProvider } from "../models/AIProvider.js";
import { PromptTemplate } from "../models/PromptTemplate.js";
import { sanitizeLogMessage } from "../config/env.js";
import { extractFinancialData, extractLegalData } from "./aiExtraction.service.js";
import {
  chatCompletionEndpoint,
  extractProviderResponseText,
  inferProviderKind,
  providerRequestSettings,
  resolveProviderApiKey
} from "./aiProviderGateway.service.js";

const schemas = {
  Financial: ["expenseStatementEntries", "hotelDetails", "fuelDetails", "tollDetails", "invoiceDetails"],
  Legal: ["contractDetails", "clauseReview", "licenseDetails", "complianceDetails", "litigationNotice"]
};

const emptyData = (category) => Object.fromEntries(schemas[category].map((key) => [key, []]));

const deterministicExtractors = {
  Financial: extractFinancialData,
  Legal: extractLegalData
};

const tryParseJson = (text = "") => {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("AI response was empty");

  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
    if (fenced) return JSON.parse(fenced);

    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("AI response was not valid JSON");
  }
};

const normalizeExtractionShape = (category, value = {}) => {
  const source = value.data && typeof value.data === "object" ? value.data : value;
  const normalized = emptyData(category);

  schemas[category].forEach((key) => {
    normalized[key] = Array.isArray(source?.[key]) ? source[key] : [];
  });

  return normalized;
};

const validateExtractionShape = (category, value = {}) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("AI extraction JSON must be an object");
  }

  const source = value.data && typeof value.data === "object" ? value.data : value;
  schemas[category].forEach((key) => {
    if (source[key] !== undefined && !Array.isArray(source[key])) {
      throw new Error(`${key} must be an array`);
    }
  });

  return normalizeExtractionShape(category, value);
};

const buildPrompt = ({ category, template, ocrText, documentType, auditType }) => `
${template.promptText}

Return strict JSON only. Do not include markdown, commentary, or explanations.

Required top-level JSON keys:
${schemas[category].map((key) => `- ${key}: array`).join("\n")}

Optional metadata keys:
- extractionConfidence: number from 0 to 1
- fieldConfidences: object

Context:
auditCategory: ${category}
auditType: ${auditType || ""}
documentType: ${documentType || ""}

OCR text:
${ocrText}
`;

const extractOpenAIText = extractProviderResponseText;

const fetchWithProviderRetry = async (provider, url, options = {}) => {
  const attempts = Math.max(1, Number(provider.maxRetries || 0) + 1);
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(Number(provider.timeout || 30000))
      });
    } catch (error) {
      lastError = error;
      if (attempt === attempts) throw lastError;
    }
  }

  throw lastError;
};

const callOpenAI = async ({ provider, apiKey, prompt }) => {
  const endpoint = chatCompletionEndpoint(provider);

  const response = await fetchWithProviderRetry(provider, endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: provider.modelName,
      messages: [
        {
          role: "system",
          content: "You extract audit data and return strict JSON only."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      ...providerRequestSettings(provider, { temperature: 0 }),
      response_format: { type: "json_object" }
    })
  });

  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || "OpenAI extraction request failed");

  return {
    rawText: extractOpenAIText(payload),
    tokenUsage: payload.usage || {},
    cost: 0
  };
};

const callGemini = async ({ provider, apiKey, prompt }) => {
  const modelName = provider.modelName || "gemini-1.5-flash";
  const endpoint = provider.baseUrl
    ? provider.baseUrl
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchWithProviderRetry(provider, endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json"
      },
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || "Gemini extraction request failed");

  return {
    rawText: extractOpenAIText(payload),
    tokenUsage: payload.usageMetadata || {},
    cost: 0
  };
};

const callLocal = async ({ provider, prompt }) => {
  const endpoint = provider.baseUrl || provider.settings?.endpoint;
  if (!endpoint) throw new Error("Local provider endpoint is not configured");

  const response = await fetchWithProviderRetry(provider, endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: provider.modelName,
      prompt,
      temperature: 0,
      response_format: "json"
    })
  });

  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || "Local extraction request failed");

  return {
    rawText: payload.response || payload.output || payload.text || JSON.stringify(payload),
    tokenUsage: payload.usage || {},
    cost: payload.cost || 0
  };
};

const callGenericJson = async ({ provider, apiKey, prompt }) => {
  const endpoint = provider.baseUrl || provider.settings?.endpoint;
  if (!endpoint) throw new Error(`${provider.providerName} base URL is not configured`);

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetchWithProviderRetry(provider, endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: provider.modelName,
      prompt,
      temperature: 0,
      response_format: "json"
    })
  });

  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || `${provider.providerName} extraction request failed`);

  return {
    rawText: payload.output_text || payload.response || payload.output || payload.text || JSON.stringify(payload),
    tokenUsage: payload.usage || {},
    cost: payload.cost || 0
  };
};

const callProvider = async ({ provider, prompt }) => {
  const resolvedKey = resolveProviderApiKey(provider);

  if (resolvedKey.keyStatus === "reentry_required") {
    throw new Error(`${provider.providerName} API key must be re-entered`);
  }

  const apiKey = resolvedKey.apiKey;
  const kind = inferProviderKind(provider);

  if (kind !== "local" && !apiKey && !provider.baseUrl) {
    throw new Error(`${provider.providerName} API key is not configured`);
  }

  if (kind === "openai" || kind === "openrouter") return callOpenAI({ provider, apiKey, prompt });
  if (kind === "gemini") return callGemini({ provider, apiKey, prompt });
  if (kind === "local") return callLocal({ provider, prompt });

  return callGenericJson({ provider, apiKey, prompt });
};

const recordProviderUsage = async ({ providerId, status, message, latencyMs }) => {
  if (!providerId) return;

  await AIProvider.updateOne(
    { _id: providerId },
    {
      $set: { lastUsedAt: new Date() },
      $push: {
        usageLogs: {
          $each: [
            {
              event: "AI Extraction",
              status,
              message,
              latencyMs,
              usedAt: new Date()
            }
          ],
          $slice: -25
        }
      }
    }
  );
};

const fallbackExtraction = ({ category, ocrText, documentType, reason }) => ({
  data: deterministicExtractors[category](ocrText, documentType),
  extractionSource: "Fallback",
  providerId: null,
  modelName: "deterministic-parser",
  promptTemplateId: null,
  rawAiResponse: "",
  extractionConfidence: 0.45,
  fieldConfidences: {},
  tokenUsage: {},
  cost: 0,
  fallbackReason: reason
});

export const extractWithConfiguredProvider = async ({ category, ocrText, documentType, auditType }) => {
  const provider =
    (await AIProvider.findOne({ isActive: true, purpose: "Extraction" })
      .select("+encryptedApiKey +apiKeyIv +apiKeyAuthTag")
      .sort({ fallbackPriority: 1, updatedAt: -1 })) ||
    (await AIProvider.findOne({ isActive: true })
    .select("+encryptedApiKey +apiKeyIv +apiKeyAuthTag")
      .sort({ fallbackPriority: 1, updatedAt: -1 }));

  const preferredTemplateType = category === "Financial" ? "Financial Extraction" : "Legal Extraction";
  const promptTemplates = await PromptTemplate.find({
    auditCategory: category,
    templateType: { $in: [preferredTemplateType, "Extraction"] },
    isActive: true
  }).sort({ updatedAt: -1 });
  const promptTemplate =
    promptTemplates.find((template) => template.templateType === preferredTemplateType) || promptTemplates[0];

  if (!provider) {
    return fallbackExtraction({ category, ocrText, documentType, reason: "No active AI provider configured." });
  }

  if (!promptTemplate) {
    return fallbackExtraction({ category, ocrText, documentType, reason: "No active extraction prompt template configured." });
  }

  try {
    const startedAt = Date.now();
    const prompt = buildPrompt({ category, template: promptTemplate, ocrText, documentType, auditType });
    const providerResult = await callProvider({ provider, prompt });
    const parsed = tryParseJson(providerResult.rawText);
    const data = validateExtractionShape(category, parsed);
    await recordProviderUsage({
      providerId: provider._id,
      status: "Completed",
      message: `${category} extraction completed with ${provider.providerName}`,
      latencyMs: Date.now() - startedAt
    });

    return {
      data,
      extractionSource: "AI",
      providerId: provider._id,
      modelName: provider.modelName,
      promptTemplateId: promptTemplate._id,
      rawAiResponse: providerResult.rawText,
      extractionConfidence: Number(parsed.extractionConfidence ?? parsed.confidence ?? 0.85),
      fieldConfidences: parsed.fieldConfidences || {},
      tokenUsage: providerResult.tokenUsage || {},
      cost: Number(providerResult.cost || 0),
      fallbackReason: ""
    };
  } catch (error) {
    const reason = sanitizeLogMessage(error.message || "AI extraction failed.");
    await recordProviderUsage({
      providerId: provider._id,
      status: "Fallback",
      message: reason,
      latencyMs: 0
    });
    return fallbackExtraction({
      category,
      ocrText,
      documentType,
      reason
    });
  }
};
