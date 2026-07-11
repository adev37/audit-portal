import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);

const {
  OPENROUTER_BASE_URL,
  chatCompletionEndpoint,
  classifyProviderFailure,
  inferProviderKind,
  providerSafeStatus,
  safeProviderErrorMessage,
  validateProviderBaseUrl
} = await import("./aiProviderGateway.service.js");

test("OpenRouter is inferred and uses the OpenRouter chat completions endpoint by default", () => {
  const provider = {
    providerName: "OpenRouter fast model",
    modelName: "openai/example-model"
  };

  assert.equal(inferProviderKind(provider), "openrouter");
  assert.equal(chatCompletionEndpoint(provider), `${OPENROUTER_BASE_URL}/chat/completions`);
});

test("provider base URL validation rejects unsafe production URLs", () => {
  assert.throws(
    () => validateProviderBaseUrl("http://example.com/v1", { nodeEnv: "production", providerKind: "openrouter" }),
    /HTTPS/
  );

  assert.throws(
    () => validateProviderBaseUrl("https://user:pass@example.com/v1", { nodeEnv: "production", providerKind: "openrouter" }),
    /must not include credentials/
  );
});

test("provider safe status marks undecryptable stored keys for re-entry", () => {
  const status = providerSafeStatus({
    providerName: "OpenRouter",
    providerKind: "openrouter",
    encryptedApiKey: "not-valid",
    apiKeyIv: "not-valid",
    apiKeyAuthTag: "not-valid"
  });

  assert.equal(status.keyStatus, "reentry_required");
  assert.equal(status.keyConfigured, false);
});

test("provider failure classification returns sanitized invalid model messages", () => {
  const reason = classifyProviderFailure({ status: 404, message: "model was not found" });
  const message = safeProviderErrorMessage({
    reason,
    status: 404,
    message: "model was not found for Bearer sk-or-" + "x".repeat(20)
  });

  assert.equal(reason, "invalid_model");
  assert.match(message, /Invalid or unavailable model/);
  assert.doesNotMatch(message, /sk-or-/);
});
