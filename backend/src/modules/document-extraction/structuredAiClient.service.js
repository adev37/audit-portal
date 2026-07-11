import crypto from "crypto";
import { AIProvider } from "../../models/AIProvider.js";
import { PromptTemplate } from "../../models/PromptTemplate.js";
import { env, sanitizeLogMessage } from "../../config/env.js";
import { chatCompletionEndpoint, classifyProviderFailure, extractProviderResponseText, inferProviderKind, providerRequestSettings, resolveProviderApiKey } from "../../services/aiProviderGateway.service.js";
import { DocumentExtractionError, EXTRACTION_ERROR_CODES } from "./documentExtraction.errors.js";

const failureCode = (reason, message = "") => {
  if (reason === "authentication_failed") return EXTRACTION_ERROR_CODES.AI_PROVIDER_AUTH_FAILED;
  if (reason === "invalid_model") return EXTRACTION_ERROR_CODES.AI_MODEL_INVALID;
  if (reason === "rate_limited") return EXTRACTION_ERROR_CODES.AI_RATE_LIMITED;
  if (reason === "timeout") return EXTRACTION_ERROR_CODES.AI_TIMEOUT;
  if (/context|token limit|too long/i.test(message)) return EXTRACTION_ERROR_CODES.AI_CONTEXT_LIMIT_EXCEEDED;
  return EXTRACTION_ERROR_CODES.AI_PROVIDER_UNAVAILABLE;
};

const safeFailureMessage = (code) => ({
  AI_PROVIDER_NOT_CONFIGURED: "No AI provider is configured for this extraction task.",
  AI_PROVIDER_AUTH_FAILED: "The AI provider rejected authentication.",
  AI_MODEL_INVALID: "The configured AI model is unavailable.",
  AI_RATE_LIMITED: "The AI provider rate limit was reached.",
  AI_TIMEOUT: "The AI provider request timed out.",
  AI_CONTEXT_LIMIT_EXCEEDED: "The document exceeds the AI model context limit.",
  AI_PROVIDER_UNAVAILABLE: "The AI provider is unavailable."
}[code] || "The AI provider request failed.");

export const selectProviderForTask = async (task) => {
  const projection = "+encryptedApiKey +apiKeyIv +apiKeyAuthTag";
  return (await AIProvider.findOne({ isActive: true, taskTypes: task }).select(projection).sort({ fallbackPriority: 1, updatedAt: -1 })) ||
    (await AIProvider.findOne({ isActive: true, purpose: "Extraction" }).select(projection).sort({ fallbackPriority: 1, updatedAt: -1 }));
};

export const selectPromptForTask = async ({ task, category }) => {
  const templateType = task === "document_classification" ? "Document Classification" : task === "extraction_repair" ? "Extraction Repair" : "Document Extraction";
  return PromptTemplate.findOne({ auditCategory: category, templateType, isActive: true }).sort({ updatedAt: -1 });
};

export const callStructuredTask = async ({ task, category, systemPrompt, userPrompt, userContent, jsonSchema, schemaName, fetchImpl = globalThis.fetch }) => {
  const provider = await selectProviderForTask(task);
  if (!provider) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED, statusCode: 503, message: safeFailureMessage(EXTRACTION_ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED) });
  const resolved = resolveProviderApiKey(provider);
  if (resolved.keyStatus !== "configured") throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_PROVIDER_AUTH_FAILED, statusCode: 502, message: safeFailureMessage(EXTRACTION_ERROR_CODES.AI_PROVIDER_AUTH_FAILED) });
  const kind = inferProviderKind(provider);
  if (!["openrouter", "openai"].includes(kind)) throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_PROVIDER_UNAVAILABLE, statusCode: 502, message: "The configured provider does not support structured extraction." });

  const promptTemplate = await selectPromptForTask({ task, category });
  const model = provider.taskModels?.[task] || provider.modelName;
  const endpoint = chatCompletionEndpoint(provider);
  const started = Date.now();
  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${resolved.apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(Number(provider.timeout || 30000)),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: `${systemPrompt}\n${promptTemplate?.promptText || ""}`.trim() },
          { role: "user", content: userContent || userPrompt }
        ],
        ...providerRequestSettings(provider, { temperature: 0 }),
        response_format: provider.settings?.supportsJsonSchema === false
          ? { type: "json_object" }
          : { type: "json_schema", json_schema: { name: schemaName, strict: true, schema: jsonSchema } }
      })
    });
  } catch (error) {
    const reason = classifyProviderFailure({ message: error.message });
    const code = failureCode(reason, error.message);
    throw new DocumentExtractionError({ code, statusCode: code === EXTRACTION_ERROR_CODES.AI_TIMEOUT ? 504 : 503, message: safeFailureMessage(code), retryable: true });
  }

  const responseText = await response.text();
  if (Buffer.byteLength(responseText) > env.documentExtraction.maxResponseBytes) {
    throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_INVALID_RESPONSE, statusCode: 502, message: "The AI provider response exceeded the safe size limit." });
  }
  let payload;
  try { payload = responseText ? JSON.parse(responseText) : {}; } catch { payload = {}; }
  if (!response.ok) {
    const upstream = sanitizeLogMessage(payload?.error?.message || "");
    const reason = classifyProviderFailure({ status: response.status, message: upstream });
    const code = failureCode(reason, upstream);
    await AIProvider.updateOne({ _id: provider._id }, { $set: { [`lastTaskError.${task}`]: { code, at: new Date() } } });
    throw new DocumentExtractionError({ code, statusCode: response.status === 429 ? 429 : 502, message: safeFailureMessage(code), retryable: [429, 500, 502, 503, 504].includes(response.status) });
  }
  const rawText = extractProviderResponseText(payload);
  if (!rawText || Buffer.byteLength(rawText) > env.documentExtraction.maxResponseBytes) {
    throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_INVALID_RESPONSE, statusCode: 502, message: "The AI provider returned an invalid structured response." });
  }
  let structured;
  try { structured = JSON.parse(rawText); } catch {
    throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_INVALID_RESPONSE, statusCode: 502, message: "The AI provider returned invalid JSON." });
  }
  await AIProvider.updateOne({ _id: provider._id }, {
    $set: { lastUsedAt: new Date(), [`lastTaskError.${task}`]: null },
    $push: { usageLogs: { $each: [{ event: task, status: "Completed", message: "Structured task completed.", latencyMs: Date.now() - started, usedAt: new Date() }], $slice: -25 } }
  });
  return {
    structured,
    rawText,
    rawDigest: crypto.createHash("sha256").update(rawText).digest("hex"),
    providerId: provider._id,
    modelId: model,
    promptVersion: promptTemplate?.version || "built-in-v2",
    usage: { ...(payload.usage || {}), requestCount: 1, retryCount: 0, durationMs: Date.now() - started }
  };
};
