import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);

const { parseEnv } = await import("./env.js");

const baseEnv = {
  NODE_ENV: "production",
  PORT: "5000",
  MONGODB_URI: "mongodb://127.0.0.1:27017/audit-test",
  JWT_SECRET: "p".repeat(40),
  AI_PROVIDER_ENCRYPTION_KEY: "q".repeat(40),
  FRONTEND_ORIGIN: "https://audit.example.com"
};

test("production startup fails when required secrets and origins are missing", () => {
  assert.throws(
    () => parseEnv({ NODE_ENV: "production", PORT: "5000" }),
    /JWT_SECRET|AI_PROVIDER_ENCRYPTION_KEY|MONGODB_URI|FRONTEND_ORIGIN/
  );
});

test("invalid environment values are rejected", () => {
  assert.throws(
    () =>
      parseEnv({
        ...baseEnv,
        PORT: "not-a-number",
        FRONTEND_ORIGIN: "not-a-url",
        COOKIE_SAME_SITE: "invalid",
        REDIS_ENABLED: "true"
      }),
    /PORT|FRONTEND_ORIGIN|COOKIE_SAME_SITE|REDIS_URL/
  );
});

test("development startup uses safe non-secret defaults when secrets are supplied", () => {
  const parsed = parseEnv({
    NODE_ENV: "development",
    JWT_SECRET: "d".repeat(40),
    AI_PROVIDER_ENCRYPTION_KEY: "k".repeat(40)
  });

  assert.equal(parsed.nodeEnv, "development");
  assert.equal(parsed.port, 5000);
  assert.equal(parsed.frontendOrigin, "http://localhost:5173");
  assert.equal(parsed.mongodbUri, "mongodb://127.0.0.1:27017/ai-audit-report-generator");
  assert.equal(parsed.cookies.secure, false);
  assert.equal(parsed.redis.enabled, false);
  assert.equal(parsed.documents.maxUploadSizeMb, 20);
  assert.deepEqual(parsed.documents.allowedTypes, ["pdf", "png", "jpg", "jpeg", "webp", "docx", "xlsx", "csv"]);
  assert.equal(parsed.documents.processingVersion, "v2");
});

test("document upload environment validation rejects unsupported types and unsafe sizes", () => {
  assert.throws(
    () => parseEnv({ ...baseEnv, DOCUMENT_ALLOWED_TYPES: "pdf,exe", MAX_UPLOAD_SIZE_MB: "0" }),
    /DOCUMENT_ALLOWED_TYPES|MAX_UPLOAD_SIZE_MB/
  );
});

test("JWT secret cannot be reused as the AI provider encryption key", () => {
  assert.throws(
    () =>
      parseEnv({
        ...baseEnv,
        AI_PROVIDER_ENCRYPTION_KEY: baseEnv.JWT_SECRET
      }),
    /AI_PROVIDER_ENCRYPTION_KEY must be different/
  );
});

test("AI provider encryption key cannot be a provider API key", () => {
  assert.throws(
    () =>
      parseEnv({
        ...baseEnv,
        AI_PROVIDER_ENCRYPTION_KEY: "sk-" + "x".repeat(40)
      }),
    /must be a dedicated random encryption secret/
  );
});

test("OPENROUTER_API_KEY is optional but must be an OpenRouter credential when present", () => {
  assert.equal(parseEnv(baseEnv).aiProviderCredentials.openrouter, undefined);

  assert.throws(
    () =>
      parseEnv({
        ...baseEnv,
        OPENROUTER_API_KEY: "sk-" + "x".repeat(40)
      }),
    /OPENROUTER_API_KEY must be an OpenRouter provider credential/
  );

  const parsed = parseEnv({
    ...baseEnv,
    OPENROUTER_API_KEY: "sk-or-" + "x".repeat(40)
  });
  assert.ok(parsed.aiProviderCredentials.openrouter);
});
