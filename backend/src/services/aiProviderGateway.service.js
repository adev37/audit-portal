import net from "node:net";
import { env, sanitizeLogMessage } from "../config/env.js";
import { decryptSecret } from "../utils/secretCrypto.js";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export const providerKinds = ["openai", "openrouter", "gemini", "local", "generic"];

export const inferProviderKind = (provider = {}) => {
  if (provider.providerKind && providerKinds.includes(provider.providerKind)) return provider.providerKind;

  const value = `${provider.providerName || ""} ${provider.baseUrl || ""}`.toLowerCase();
  if (value.includes("openrouter")) return "openrouter";
  if (value.includes("openai") || value.includes("openrouter.ai")) return "openai";
  if (value.includes("gemini") || value.includes("generativelanguage.googleapis.com")) return "gemini";
  if (value.includes("local") || value.includes("localhost") || value.includes("127.0.0.1")) return "local";
  return "generic";
};

const isPrivateIp = (hostname = "") => {
  const normalized = hostname.replace(/^\[|\]$/g, "");
  if (["localhost", "127.0.0.1", "::1"].includes(normalized)) return true;

  if (net.isIP(normalized) === 4) {
    const [first, second] = normalized.split(".").map(Number);
    return first === 10 || first === 127 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
  }

  return false;
};

export const validateProviderBaseUrl = (baseUrl = "", { nodeEnv = env.nodeEnv, providerKind = "generic" } = {}) => {
  const trimmed = String(baseUrl || "").trim();
  if (!trimmed) return "";

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Provider base URL must be a valid URL");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Provider base URL must use HTTP or HTTPS");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Provider base URL must not include credentials");
  }

  const localAllowed = nodeEnv !== "production" || providerKind === "local";
  if (!localAllowed && parsed.protocol !== "https:") {
    throw new Error("Provider base URL must use HTTPS outside local development");
  }

  if (!localAllowed && isPrivateIp(parsed.hostname)) {
    throw new Error("Provider base URL must not target local or private network addresses");
  }

  return trimmed.replace(/\/+$/, "");
};

export const defaultProviderBaseUrl = (provider = {}) => {
  const kind = inferProviderKind(provider);
  if (kind === "openrouter") return OPENROUTER_BASE_URL;
  if (kind === "openai") return "https://api.openai.com/v1";
  return "";
};

export const providerEndpoint = (provider = {}) =>
  provider.baseUrl || provider.settings?.baseUrl || provider.settings?.endpoint || defaultProviderBaseUrl(provider);

export const joinUrl = (baseUrl, path) => `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

export const chatCompletionEndpoint = (provider = {}) => {
  const baseUrl = providerEndpoint(provider);
  if (!baseUrl) return "";
  if (/\/chat\/completions\/?$/i.test(baseUrl)) return baseUrl;
  return joinUrl(baseUrl, "chat/completions");
};

export const modelsEndpoint = (provider = {}) => {
  const baseUrl = providerEndpoint(provider);
  if (!baseUrl) return "";
  if (/\/models\/?$/i.test(baseUrl)) return baseUrl;
  if (/\/chat\/completions\/?$/i.test(baseUrl)) return baseUrl.replace(/\/chat\/completions\/?$/i, "/models");
  return joinUrl(baseUrl, "models");
};

export const validateProviderPayload = (payload = {}, { nodeEnv = env.nodeEnv } = {}) => {
  const providerKind = payload.providerKind || inferProviderKind(payload);
  if (!providerKinds.includes(providerKind)) {
    throw new Error("Provider kind is not supported");
  }

  const modelName = String(payload.modelName || "").trim();
  if (!modelName) {
    throw new Error("Model name is required");
  }

  const baseUrl = validateProviderBaseUrl(payload.baseUrl || "", { nodeEnv, providerKind });

  return {
    ...payload,
    providerKind,
    modelName,
    baseUrl
  };
};

const storedKeyPayload = (provider = {}) => ({
  encryptedValue: provider.encryptedApiKey,
  iv: provider.apiKeyIv,
  authTag: provider.apiKeyAuthTag
});

export const resolveProviderApiKey = (provider = {}) => {
  const hasStoredKey = Boolean(provider.encryptedApiKey && provider.apiKeyIv && provider.apiKeyAuthTag);

  if (hasStoredKey) {
    try {
      const apiKey = decryptSecret(storedKeyPayload(provider));
      if (apiKey) return { apiKey, keyStatus: "configured", keySource: "database" };
    } catch {
      return { apiKey: "", keyStatus: "reentry_required", keySource: "database" };
    }
  }

  if (inferProviderKind(provider) === "openrouter" && env.aiProviderCredentials.openrouter) {
    return { apiKey: env.aiProviderCredentials.openrouter, keyStatus: "configured", keySource: "environment" };
  }

  return { apiKey: "", keyStatus: hasStoredKey ? "reentry_required" : "missing", keySource: "none" };
};

export const providerSafeStatus = (provider = {}) => {
  const resolved = resolveProviderApiKey(provider);
  return {
    keyStatus: resolved.keyStatus,
    keyConfigured: resolved.keyStatus === "configured",
    keySource: resolved.keySource
  };
};

export const providerRequestSettings = (provider = {}, overrides = {}) => {
  const settings = provider.settings || {};
  const maxTokens = Number(overrides.maxTokens ?? provider.maxTokens ?? settings.maxTokens ?? 0);
  const temperature = Number(overrides.temperature ?? provider.temperature ?? settings.temperature ?? NaN);
  const payload = {};

  if (Number.isFinite(maxTokens) && maxTokens > 0) payload.max_tokens = maxTokens;
  if (Number.isFinite(temperature)) payload.temperature = temperature;

  return payload;
};

export const extractProviderResponseText = (payload = {}) =>
  payload.output_text ||
  payload.choices?.[0]?.message?.content ||
  payload.candidates?.[0]?.content?.parts?.map((part) => part.text).join("") ||
  "";

export const classifyProviderFailure = ({ status = 0, message = "" } = {}) => {
  if (status === 401 || status === 403) return "authentication_failed";
  if (status === 404 || /model/i.test(message)) return "invalid_model";
  if (status === 408 || /timeout|timed out/i.test(message)) return "timeout";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "provider_unavailable";
  return "request_failed";
};

export const safeProviderErrorMessage = ({ reason, status, message }) => {
  const cleanMessage = sanitizeLogMessage(message || "");
  const suffix = cleanMessage ? `: ${cleanMessage}` : "";

  if (reason === "authentication_failed") return `Authentication failed${status ? ` with HTTP ${status}` : ""}`;
  if (reason === "invalid_model") return `Invalid or unavailable model${suffix}`;
  if (reason === "rate_limited") return "Provider rate limit reached";
  if (reason === "timeout") return "Provider request timed out";
  if (reason === "provider_unavailable") return `Provider unavailable${status ? ` with HTTP ${status}` : ""}`;
  return `Provider request failed${status ? ` with HTTP ${status}` : ""}${suffix}`;
};

export const fetchWithProviderTimeout = async (provider, url, options = {}) =>
  fetch(url, {
    ...options,
    signal: AbortSignal.timeout(Number(provider.timeout || 30000))
  });

export const parseProviderJson = async (response) => {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: sanitizeLogMessage(text.slice(0, 300)) };
  }
};

export const testOpenAICompatibleProvider = async ({ provider, apiKey }) => {
  if (!apiKey) {
    return {
      status: "Failed",
      reason: "authentication_failed",
      message: "API key is not configured"
    };
  }

  const endpoint = chatCompletionEndpoint(provider);
  if (!endpoint) {
    return {
      status: "Failed",
      reason: "request_failed",
      message: "Provider base URL is not configured"
    };
  }

  try {
    const response = await fetchWithProviderTimeout(provider, endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: provider.modelName,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        temperature: 0
      })
    });
    const payload = await parseProviderJson(response);

    if (!response.ok) {
      const upstreamMessage = payload.error?.message || payload.message || "";
      const reason = classifyProviderFailure({ status: response.status, message: upstreamMessage });
      return {
        status: "Failed",
        reason,
        message: safeProviderErrorMessage({ reason, status: response.status, message: upstreamMessage })
      };
    }

    return {
      status: "Passed",
      reason: "ok",
      message: `Connection passed with HTTP ${response.status}`
    };
  } catch (error) {
    const reason = classifyProviderFailure({ message: error.message });
    return {
      status: "Failed",
      reason,
      message: safeProviderErrorMessage({ reason, message: error.message })
    };
  }
};
