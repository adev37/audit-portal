import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const nodeEnvValues = ["development", "test", "production"];
const cookieSameSiteValues = ["lax", "strict", "none"];
const storageDriverValues = ["local", "s3"];
const ocrProviderValues = ["none", "local", "cloud"];
const supportedDocumentTypes = new Set(["pdf", "png", "jpg", "jpeg", "webp", "docx", "xlsx", "csv"]);

const blankToUndefined = (value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

const optionalString = () => z.preprocess(blankToUndefined, z.string().trim().optional());

const optionalUrl = (name) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .url(`${name} must be a valid URL`)
      .optional()
  );

const optionalMongoUri = (name) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .refine((value) => {
        try {
          const url = new URL(value);
          return ["mongodb:", "mongodb+srv:"].includes(url.protocol);
        } catch {
          return false;
        }
      }, `${name} must be a valid MongoDB URI`)
      .optional()
  );

const booleanString = (defaultValue) =>
  z.preprocess((value) => {
    const normalized = blankToUndefined(value);
    if (normalized === undefined) return defaultValue;
    if (typeof normalized === "boolean") return normalized;
    if (typeof normalized !== "string") return normalized;

    if (["true", "1", "yes", "on"].includes(normalized.toLowerCase())) return true;
    if (["false", "0", "no", "off"].includes(normalized.toLowerCase())) return false;
    return normalized;
  }, defaultValue === undefined ? z.boolean().optional() : z.boolean());

const numberString = ({ defaultValue, min, max, name }) =>
  z.preprocess((value) => {
    const normalized = blankToUndefined(value);
    if (normalized === undefined) return defaultValue;
    if (typeof normalized === "number") return normalized;
    if (typeof normalized !== "string") return normalized;

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : normalized;
  }, z.number().int(`${name} must be an integer`).min(min, `${name} must be at least ${min}`).max(max, `${name} must be at most ${max}`));

const decimalString = ({ defaultValue, min, max, name }) =>
  z.preprocess((value) => {
    const normalized = blankToUndefined(value);
    if (normalized === undefined) return defaultValue;
    if (typeof normalized === "number") return normalized;
    if (typeof normalized !== "string") return normalized;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : normalized;
  }, z.number().min(min, `${name} must be at least ${min}`).max(max, `${name} must be at most ${max}`));

const requiredSecret = (name) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ error: `${name} is required` })
      .trim()
      .min(32, `${name} must be at least 32 characters`)
  );

const looksLikePlaceholderSecret = (value = "") =>
  [/^replace-with/i, /^your-/i, /change-?me/i, /development-only/i].some((pattern) => pattern.test(value));

const looksLikeProviderApiKey = (value = "") =>
  [/^sk-/i, /^sk-or-/i, /^AIza[0-9A-Za-z_-]+/, /^xox[baprs]-/i].some((pattern) => pattern.test(value));

const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(nodeEnvValues).default("development"),
    PORT: numberString({ defaultValue: 5000, min: 1, max: 65535, name: "PORT" }),
    MONGODB_URI: optionalMongoUri("MONGODB_URI"),
    MONGO_URI: optionalMongoUri("MONGO_URI"),
    JWT_SECRET: requiredSecret("JWT_SECRET"),
    JWT_EXPIRES_IN: z.preprocess(blankToUndefined, z.string().trim().default("7d")),
    AI_PROVIDER_ENCRYPTION_KEY: requiredSecret("AI_PROVIDER_ENCRYPTION_KEY"),
    FRONTEND_ORIGIN: optionalUrl("FRONTEND_ORIGIN"),
    CLIENT_URL: optionalUrl("CLIENT_URL"),
    COOKIE_SECURE: booleanString(undefined),
    COOKIE_SAME_SITE: z.preprocess(blankToUndefined, z.enum(cookieSameSiteValues).optional()),
    COOKIE_DOMAIN: optionalString(),
    COOKIE_MAX_AGE_MS: numberString({
      defaultValue: 7 * 24 * 60 * 60 * 1000,
      min: 60_000,
      max: 90 * 24 * 60 * 60 * 1000,
      name: "COOKIE_MAX_AGE_MS"
    }),
    STORAGE_DRIVER: z.preprocess(blankToUndefined, z.enum(storageDriverValues).default("local")),
    UPLOAD_DIR: z.preprocess(blankToUndefined, z.string().trim().default("./private-uploads")),
    MAX_UPLOAD_SIZE_MB: numberString({
      defaultValue: 20,
      min: 1,
      max: 100,
      name: "MAX_UPLOAD_SIZE_MB"
    }),
    DOCUMENT_ALLOWED_TYPES: z.preprocess(
      blankToUndefined,
      z.string().trim().default("pdf,png,jpg,jpeg,webp,docx,xlsx,csv")
    ),
    DOCUMENT_PROCESSING_VERSION: z.preprocess(blankToUndefined, z.string().trim().default("v2")),
    STORAGE_PUBLIC_BASE_URL: optionalUrl("STORAGE_PUBLIC_BASE_URL"),
    S3_BUCKET: optionalString(),
    S3_REGION: optionalString(),
    S3_ACCESS_KEY_ID: optionalString(),
    S3_SECRET_ACCESS_KEY: optionalString(),
    REDIS_ENABLED: booleanString(false),
    REDIS_URL: optionalUrl("REDIS_URL"),
    REDIS_DB: numberString({ defaultValue: 0, min: 0, max: 15, name: "REDIS_DB" }),
    OCR_PROVIDER: z.preprocess(blankToUndefined, z.enum(ocrProviderValues).default("none")),
    OCR_API_KEY: optionalString(),
    OCR_SERVICE_ENABLED: booleanString(false),
    OCR_SERVICE_URL: optionalUrl("OCR_SERVICE_URL"),
    OCR_SERVICE_TOKEN: optionalString(),
    OCR_REQUEST_TIMEOUT_MS: numberString({ defaultValue: 120000, min: 1000, max: 600000, name: "OCR_REQUEST_TIMEOUT_MS" }),
    OCR_MAX_RETRIES: numberString({ defaultValue: 2, min: 0, max: 5, name: "OCR_MAX_RETRIES" }),
    OCR_AUTO_ACCEPT_CONFIDENCE: decimalString({ defaultValue: 0.9, min: 0, max: 1, name: "OCR_AUTO_ACCEPT_CONFIDENCE" }),
    OCR_REVIEW_CONFIDENCE: decimalString({ defaultValue: 0.7, min: 0, max: 1, name: "OCR_REVIEW_CONFIDENCE" }),
    OCR_MIN_QUALITY_SCORE: decimalString({ defaultValue: 0.6, min: 0, max: 1, name: "OCR_MIN_QUALITY_SCORE" }),
    OCR_MAX_PAGES: numberString({ defaultValue: 100, min: 1, max: 500, name: "OCR_MAX_PAGES" }),
    OCR_JOB_MAX_ATTEMPTS: numberString({ defaultValue: 3, min: 1, max: 10, name: "OCR_JOB_MAX_ATTEMPTS" }),
    OCR_JOB_LOCK_TIMEOUT_MS: numberString({ defaultValue: 300000, min: 30000, max: 3600000, name: "OCR_JOB_LOCK_TIMEOUT_MS" }),
    OCR_WORKER_POLL_MS: numberString({ defaultValue: 1000, min: 250, max: 60000, name: "OCR_WORKER_POLL_MS" }),
    DOCUMENT_PROCESSING_WORKER_ENABLED: booleanString(false),
    DOCUMENT_PROCESSING_WORKER_ID: optionalString(),
    DOCUMENT_PROCESSING_POLL_INTERVAL_MS: numberString({ defaultValue: 1000, min: 250, max: 60000, name: "DOCUMENT_PROCESSING_POLL_INTERVAL_MS" }),
    DOCUMENT_PROCESSING_LOCK_TIMEOUT_MS: numberString({ defaultValue: 300000, min: 30000, max: 3600000, name: "DOCUMENT_PROCESSING_LOCK_TIMEOUT_MS" }),
    DOCUMENT_PROCESSING_MAX_ATTEMPTS: numberString({ defaultValue: 3, min: 1, max: 10, name: "DOCUMENT_PROCESSING_MAX_ATTEMPTS" }),
    DOCUMENT_EXTRACTION_VERSION: z.preprocess(blankToUndefined, z.string().trim().default("extraction-v2")),
    DOCUMENT_CLASSIFICATION_VERSION: z.preprocess(blankToUndefined, z.string().trim().default("classification-v2")),
    DOCUMENT_EXTRACTION_WORKER_ENABLED: booleanString(false),
    DOCUMENT_EXTRACTION_WORKER_ID: optionalString(),
    DOCUMENT_EXTRACTION_POLL_INTERVAL_MS: numberString({ defaultValue: 1000, min: 250, max: 60000, name: "DOCUMENT_EXTRACTION_POLL_INTERVAL_MS" }),
    DOCUMENT_EXTRACTION_LOCK_TIMEOUT_MS: numberString({ defaultValue: 300000, min: 30000, max: 3600000, name: "DOCUMENT_EXTRACTION_LOCK_TIMEOUT_MS" }),
    DOCUMENT_EXTRACTION_MAX_ATTEMPTS: numberString({ defaultValue: 3, min: 1, max: 10, name: "DOCUMENT_EXTRACTION_MAX_ATTEMPTS" }),
    EXTRACTION_AUTO_ACCEPT_CONFIDENCE: decimalString({ defaultValue: 0.92, min: 0, max: 1, name: "EXTRACTION_AUTO_ACCEPT_CONFIDENCE" }),
    EXTRACTION_REVIEW_CONFIDENCE: decimalString({ defaultValue: 0.75, min: 0, max: 1, name: "EXTRACTION_REVIEW_CONFIDENCE" }),
    EXTRACTION_MAX_LINE_ITEMS: numberString({ defaultValue: 500, min: 1, max: 2000, name: "EXTRACTION_MAX_LINE_ITEMS" }),
    EXTRACTION_MAX_CUSTOM_FIELDS: numberString({ defaultValue: 100, min: 1, max: 500, name: "EXTRACTION_MAX_CUSTOM_FIELDS" }),
    EXTRACTION_MAX_VISION_PAGES: numberString({ defaultValue: 5, min: 0, max: 20, name: "EXTRACTION_MAX_VISION_PAGES" }),
    EXTRACTION_MAX_VISION_DIMENSION: numberString({ defaultValue: 2000, min: 500, max: 5000, name: "EXTRACTION_MAX_VISION_DIMENSION" }),
    EXTRACTION_MAX_VISION_BYTES: numberString({ defaultValue: 10 * 1024 * 1024, min: 1024 * 1024, max: 50 * 1024 * 1024, name: "EXTRACTION_MAX_VISION_BYTES" }),
    EXTRACTION_MAX_RESPONSE_BYTES: numberString({ defaultValue: 2 * 1024 * 1024, min: 10000, max: 10 * 1024 * 1024, name: "EXTRACTION_MAX_RESPONSE_BYTES" }),
    EXTRACTION_MAX_PLAIN_TEXT_BYTES: numberString({ defaultValue: 500000, min: 10000, max: 5 * 1024 * 1024, name: "EXTRACTION_MAX_PLAIN_TEXT_BYTES" }),
    EXTRACTION_RAW_RESPONSE_RETENTION_DAYS: numberString({ defaultValue: 30, min: 0, max: 365, name: "EXTRACTION_RAW_RESPONSE_RETENTION_DAYS" }),
    OPENAI_API_KEY: optionalString(),
    OPENROUTER_API_KEY: optionalString(),
    GEMINI_API_KEY: optionalString(),
    ANTHROPIC_API_KEY: optionalString(),
    DEV_SEED_CREATE_USERS: booleanString(false),
    DEV_SEED_ADMIN_NAME: optionalString(),
    DEV_SEED_ADMIN_EMAIL: optionalString(),
    DEV_SEED_ADMIN_PASSWORD: optionalString(),
    DEV_SEED_AUDITOR_NAME: optionalString(),
    DEV_SEED_AUDITOR_EMAIL: optionalString(),
    DEV_SEED_AUDITOR_PASSWORD: optionalString(),
    DEV_SEED_DATA_ENTRY_NAME: optionalString(),
    DEV_SEED_DATA_ENTRY_EMAIL: optionalString(),
    DEV_SEED_DATA_ENTRY_PASSWORD: optionalString()
  })
  .superRefine((values, ctx) => {
    const mongodbUri = values.MONGODB_URI || values.MONGO_URI;
    const frontendOrigin = values.FRONTEND_ORIGIN || values.CLIENT_URL;

    if (values.NODE_ENV === "production") {
      if (!mongodbUri) {
        ctx.addIssue({
          code: "custom",
          path: ["MONGODB_URI"],
          message: "MONGODB_URI is required in production"
        });
      }

      if (!frontendOrigin) {
        ctx.addIssue({
          code: "custom",
          path: ["FRONTEND_ORIGIN"],
          message: "FRONTEND_ORIGIN is required in production"
        });
      }

      for (const key of ["JWT_SECRET", "AI_PROVIDER_ENCRYPTION_KEY"]) {
        if (looksLikePlaceholderSecret(values[key])) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} must not use an insecure placeholder value in production`
          });
        }
      }
    }

    if (values.JWT_SECRET === values.AI_PROVIDER_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["AI_PROVIDER_ENCRYPTION_KEY"],
        message: "AI_PROVIDER_ENCRYPTION_KEY must be different from JWT_SECRET"
      });
    }

    if (looksLikeProviderApiKey(values.AI_PROVIDER_ENCRYPTION_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["AI_PROVIDER_ENCRYPTION_KEY"],
        message: "AI_PROVIDER_ENCRYPTION_KEY must be a dedicated random encryption secret, not a provider API key"
      });
    }

    if (values.OPENROUTER_API_KEY && !/^sk-or-/i.test(values.OPENROUTER_API_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["OPENROUTER_API_KEY"],
        message: "OPENROUTER_API_KEY must be an OpenRouter provider credential"
      });
    }

    if (values.REDIS_ENABLED && !values.REDIS_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["REDIS_URL"],
        message: "REDIS_URL is required when REDIS_ENABLED=true"
      });
    }

    if (values.OCR_SERVICE_ENABLED) {
      if (!values.OCR_SERVICE_URL) {
        ctx.addIssue({ code: "custom", path: ["OCR_SERVICE_URL"], message: "OCR_SERVICE_URL is required when OCR_SERVICE_ENABLED=true" });
      } else {
        const hostname = new URL(values.OCR_SERVICE_URL).hostname;
        if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname)) {
          ctx.addIssue({ code: "custom", path: ["OCR_SERVICE_URL"], message: "OCR_SERVICE_URL must use a loopback host" });
        }
      }
      if (!values.OCR_SERVICE_TOKEN || values.OCR_SERVICE_TOKEN.length < 32) {
        ctx.addIssue({ code: "custom", path: ["OCR_SERVICE_TOKEN"], message: "OCR_SERVICE_TOKEN must be at least 32 characters when OCR is enabled" });
      }
    }

    if (values.OCR_REVIEW_CONFIDENCE > values.OCR_AUTO_ACCEPT_CONFIDENCE) {
      ctx.addIssue({ code: "custom", path: ["OCR_REVIEW_CONFIDENCE"], message: "OCR_REVIEW_CONFIDENCE cannot exceed OCR_AUTO_ACCEPT_CONFIDENCE" });
    }

    if (values.EXTRACTION_REVIEW_CONFIDENCE > values.EXTRACTION_AUTO_ACCEPT_CONFIDENCE) {
      ctx.addIssue({ code: "custom", path: ["EXTRACTION_REVIEW_CONFIDENCE"], message: "EXTRACTION_REVIEW_CONFIDENCE cannot exceed EXTRACTION_AUTO_ACCEPT_CONFIDENCE" });
    }

    if (values.STORAGE_DRIVER === "s3") {
      for (const key of ["S3_BUCKET", "S3_REGION"]) {
        if (!values[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when STORAGE_DRIVER=s3`
          });
        }
      }
    }

    const allowedDocumentTypes = values.DOCUMENT_ALLOWED_TYPES.split(",")
      .map((value) => value.trim().toLowerCase().replace(/^\./, ""))
      .filter(Boolean);

    if (!allowedDocumentTypes.length || allowedDocumentTypes.some((value) => !supportedDocumentTypes.has(value))) {
      ctx.addIssue({
        code: "custom",
        path: ["DOCUMENT_ALLOWED_TYPES"],
        message: `DOCUMENT_ALLOWED_TYPES must contain only: ${[...supportedDocumentTypes].join(", ")}`
      });
    }

    if (values.DEV_SEED_CREATE_USERS) {
      for (const key of [
        "DEV_SEED_ADMIN_EMAIL",
        "DEV_SEED_ADMIN_PASSWORD",
        "DEV_SEED_AUDITOR_EMAIL",
        "DEV_SEED_AUDITOR_PASSWORD",
        "DEV_SEED_DATA_ENTRY_EMAIL",
        "DEV_SEED_DATA_ENTRY_PASSWORD"
      ]) {
        if (!values[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when DEV_SEED_CREATE_USERS=true`
          });
        }
      }
    }
  });

const formatEnvErrors = (error) =>
  error.issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "environment";
      return `${path}: ${issue.message}`;
    })
    .join("\n- ");

export const parseEnv = (source = process.env) => {
  const result = rawEnvSchema.safeParse(source);

  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n- ${formatEnvErrors(result.error)}`);
  }

  const raw = result.data;
  const nodeEnv = raw.NODE_ENV;
  const mongodbUri = raw.MONGODB_URI || raw.MONGO_URI || "mongodb://127.0.0.1:27017/ai-audit-report-generator";
  const frontendOrigin = raw.FRONTEND_ORIGIN || raw.CLIENT_URL || "http://localhost:5173";
  const cookieSecure = raw.COOKIE_SECURE ?? nodeEnv === "production";
  const cookieSameSite = raw.COOKIE_SAME_SITE || (nodeEnv === "production" ? "none" : "lax");

  return {
    nodeEnv,
    port: raw.PORT,
    mongodbUri,
    mongoUri: mongodbUri,
    jwtSecret: raw.JWT_SECRET,
    jwtExpiresIn: raw.JWT_EXPIRES_IN,
    aiProviderEncryptionKey: raw.AI_PROVIDER_ENCRYPTION_KEY,
    frontendOrigin,
    clientUrl: frontendOrigin,
    cookies: {
      secure: cookieSecure,
      sameSite: cookieSameSite,
      domain: raw.COOKIE_DOMAIN,
      maxAgeMs: raw.COOKIE_MAX_AGE_MS
    },
    storage: {
      driver: raw.STORAGE_DRIVER,
      uploadDir: raw.UPLOAD_DIR,
      publicBaseUrl: raw.STORAGE_PUBLIC_BASE_URL,
      s3: {
        bucket: raw.S3_BUCKET,
        region: raw.S3_REGION,
        accessKeyId: raw.S3_ACCESS_KEY_ID,
        secretAccessKey: raw.S3_SECRET_ACCESS_KEY
      }
    },
    documents: {
      maxUploadSizeMb: raw.MAX_UPLOAD_SIZE_MB,
      maxUploadSizeBytes: raw.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
      allowedTypes: [...new Set(raw.DOCUMENT_ALLOWED_TYPES.split(",").map((value) => value.trim().toLowerCase().replace(/^\./, "")).filter(Boolean))],
      processingVersion: raw.DOCUMENT_PROCESSING_VERSION
    },
    redis: {
      enabled: raw.REDIS_ENABLED,
      url: raw.REDIS_URL,
      db: raw.REDIS_DB
    },
    ocr: {
      provider: raw.OCR_PROVIDER,
      apiKey: raw.OCR_API_KEY
    },
    ocrService: {
      enabled: raw.OCR_SERVICE_ENABLED,
      url: raw.OCR_SERVICE_URL || "http://127.0.0.1:8100",
      token: raw.OCR_SERVICE_TOKEN,
      timeoutMs: raw.OCR_REQUEST_TIMEOUT_MS,
      maxRetries: raw.OCR_MAX_RETRIES,
      autoAcceptConfidence: raw.OCR_AUTO_ACCEPT_CONFIDENCE,
      reviewConfidence: raw.OCR_REVIEW_CONFIDENCE,
      minQualityScore: raw.OCR_MIN_QUALITY_SCORE,
      maxPages: raw.OCR_MAX_PAGES,
      jobMaxAttempts: raw.OCR_JOB_MAX_ATTEMPTS,
      lockTimeoutMs: raw.OCR_JOB_LOCK_TIMEOUT_MS,
      workerPollMs: raw.OCR_WORKER_POLL_MS
    },
    documentProcessingWorker: {
      enabled: raw.DOCUMENT_PROCESSING_WORKER_ENABLED && nodeEnv !== "test",
      id: raw.DOCUMENT_PROCESSING_WORKER_ID,
      pollIntervalMs: raw.DOCUMENT_PROCESSING_POLL_INTERVAL_MS,
      lockTimeoutMs: raw.DOCUMENT_PROCESSING_LOCK_TIMEOUT_MS,
      maxAttempts: raw.DOCUMENT_PROCESSING_MAX_ATTEMPTS
    },
    documentExtraction: {
      version: raw.DOCUMENT_EXTRACTION_VERSION,
      classificationVersion: raw.DOCUMENT_CLASSIFICATION_VERSION,
      autoAcceptConfidence: raw.EXTRACTION_AUTO_ACCEPT_CONFIDENCE,
      reviewConfidence: raw.EXTRACTION_REVIEW_CONFIDENCE,
      maxLineItems: raw.EXTRACTION_MAX_LINE_ITEMS,
      maxCustomFields: raw.EXTRACTION_MAX_CUSTOM_FIELDS,
      maxVisionPages: raw.EXTRACTION_MAX_VISION_PAGES,
      maxVisionDimension: raw.EXTRACTION_MAX_VISION_DIMENSION,
      maxVisionBytes: raw.EXTRACTION_MAX_VISION_BYTES,
        maxResponseBytes: raw.EXTRACTION_MAX_RESPONSE_BYTES,
        maxPlainTextBytes: raw.EXTRACTION_MAX_PLAIN_TEXT_BYTES,
      rawResponseRetentionDays: raw.EXTRACTION_RAW_RESPONSE_RETENTION_DAYS
    },
    documentExtractionWorker: {
      enabled: raw.DOCUMENT_EXTRACTION_WORKER_ENABLED && nodeEnv !== "test",
      id: raw.DOCUMENT_EXTRACTION_WORKER_ID,
      pollIntervalMs: raw.DOCUMENT_EXTRACTION_POLL_INTERVAL_MS,
      lockTimeoutMs: raw.DOCUMENT_EXTRACTION_LOCK_TIMEOUT_MS,
      maxAttempts: raw.DOCUMENT_EXTRACTION_MAX_ATTEMPTS
    },
    aiProviderCredentials: {
      openai: raw.OPENAI_API_KEY,
      openrouter: raw.OPENROUTER_API_KEY,
      gemini: raw.GEMINI_API_KEY,
      anthropic: raw.ANTHROPIC_API_KEY
    },
    seed: {
      createUsers: raw.DEV_SEED_CREATE_USERS,
      users: {
        admin: {
          name: raw.DEV_SEED_ADMIN_NAME || "Development Admin",
          email: raw.DEV_SEED_ADMIN_EMAIL,
          password: raw.DEV_SEED_ADMIN_PASSWORD
        },
        auditor: {
          name: raw.DEV_SEED_AUDITOR_NAME || "Development Auditor",
          email: raw.DEV_SEED_AUDITOR_EMAIL,
          password: raw.DEV_SEED_AUDITOR_PASSWORD
        },
        dataEntry: {
          name: raw.DEV_SEED_DATA_ENTRY_NAME || "Development Data Entry",
          email: raw.DEV_SEED_DATA_ENTRY_EMAIL,
          password: raw.DEV_SEED_DATA_ENTRY_PASSWORD
        }
      }
    }
  };
};

export const env = parseEnv();

const sensitiveValues = () =>
  [
    env.jwtSecret,
    env.aiProviderEncryptionKey,
    env.ocr.apiKey,
    env.ocrService.token,
    env.aiProviderCredentials.openai,
    env.aiProviderCredentials.openrouter,
    env.aiProviderCredentials.gemini,
    env.aiProviderCredentials.anthropic,
    env.storage.s3.accessKeyId,
    env.storage.s3.secretAccessKey
  ].filter(Boolean);

export const sanitizeLogMessage = (value = "") => {
  let sanitized = String(value || "");

  for (const secret of sensitiveValues()) {
    sanitized = sanitized.split(secret).join("[redacted]");
  }

  return sanitized
    .replace(/(mongodb(?:\+srv)?:\/\/)([^:@\s]+):([^@\s]+)@/gi, "$1[redacted]@")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/sk-or-[A-Za-z0-9._~+/=-]+/gi, "[redacted]")
    .replace(/sk-[A-Za-z0-9._~+/=-]+/gi, "[redacted]");
};

export const startupSummary = () => ({
  environment: env.nodeEnv,
  port: env.port,
  database: env.mongodbUri ? "configured" : "not configured",
  frontendOrigin: env.frontendOrigin,
  cookies: {
    secure: env.cookies.secure,
    sameSite: env.cookies.sameSite,
    domain: env.cookies.domain ? "configured" : "not configured"
  },
  storage: env.storage.driver,
  redis: env.redis.enabled ? "enabled" : "disabled",
  ocrProvider: env.ocr.provider,
  ocrService: env.ocrService.enabled ? "enabled" : "disabled",
  documentProcessingWorker: env.documentProcessingWorker.enabled ? "enabled" : "disabled",
  documentExtractionWorker: env.documentExtractionWorker.enabled ? "enabled" : "disabled",
  aiProviderEnvCredentials: {
    openai: Boolean(env.aiProviderCredentials.openai),
    openrouter: Boolean(env.aiProviderCredentials.openrouter),
    gemini: Boolean(env.aiProviderCredentials.gemini),
    anthropic: Boolean(env.aiProviderCredentials.anthropic)
  }
});
