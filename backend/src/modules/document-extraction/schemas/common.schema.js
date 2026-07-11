import { z } from "zod";
import { env } from "../../../config/env.js";

export const FIELD_STATUS_VALUES = ["extracted", "not_found", "ambiguous", "conflicting", "unreadable", "derived", "manually_corrected", "verified"];
export const COMMON_FIELD_KEYS = [
  "documentTitle", "documentNumber", "documentDate", "issueDate", "dueDate", "vendorName", "issuerName",
  "customerName", "employeeName", "currency", "subtotal", "taxAmount", "discountAmount", "totalAmount",
  "paymentMode", "paymentReference", "description", "department", "location", "billingPeriod", "servicePeriod", "taxIdentifiers"
];

const primitiveValue = z.union([z.string().max(20_000), z.number().finite(), z.boolean(), z.null()]);

export const modelEvidenceReferenceSchema = z.object({
  pageNumber: z.number().int().min(1),
  text: z.string().min(1).max(1000),
  boundingBox: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }).strict().optional()
}).strict();

export const fieldValueSchema = z.object({
  value: primitiveValue.optional().default(null),
  rawValue: primitiveValue.optional(),
  normalizedValue: primitiveValue.optional(),
  dataType: z.enum(["string", "number", "decimal", "date", "currency", "boolean", "identifier", "percentage", "null"]),
  confidence: z.number().min(0).max(1).nullable().optional(),
  confidenceSource: z.enum(["model", "ai_and_evidence", "evidence", "deterministic", "manual", "legacy"]).optional().default("model"),
  status: z.enum(FIELD_STATUS_VALUES).default("extracted"),
  evidenceReferences: z.array(modelEvidenceReferenceSchema).max(20).default([]),
  warnings: z.array(z.string().max(500)).max(20).default([])
}).strict();

export const commonFieldsSchema = z.object(Object.fromEntries(COMMON_FIELD_KEYS.map((key) => [key, fieldValueSchema.optional()])))
  .strict()
  .default({});

export const lineItemSchema = z.object({
  description: fieldValueSchema.optional(),
  quantity: fieldValueSchema.optional(),
  unitPrice: fieldValueSchema.optional(),
  amount: fieldValueSchema.optional(),
  taxRate: fieldValueSchema.optional(),
  categorySuggestion: fieldValueSchema.optional(),
  evidenceReferences: z.array(modelEvidenceReferenceSchema).max(20).default([])
}).strict();

export const safeCustomKey = (value) => /^[a-z][a-z0-9_]{0,63}$/.test(value) && !["__proto__", "prototype", "constructor"].includes(value);

export const sanitizeCustomFieldKey = (value = "") => {
  const raw = String(value).normalize("NFKC").toLowerCase().trim();
  if (["__proto__", "prototype", "constructor"].includes(raw) || raw.includes("$") || raw.includes(".")) throw new Error("Custom field key is unsafe");
  const normalized = raw
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
  if (!safeCustomKey(normalized)) throw new Error("Custom field key is unsafe");
  return normalized;
};

export const customFieldSchema = z.object({
  label: z.string().min(1).max(200),
  key: z.string().transform(sanitizeCustomFieldKey).refine(safeCustomKey),
  field: fieldValueSchema
}).strict();

export const namedFieldSchema = z.object({
  type: z.string().min(1).max(100),
  field: fieldValueSchema
}).strict();

export const validationIssueInputSchema = z.object({
  code: z.string().min(1).max(100),
  severity: z.enum(["low", "medium", "high", "critical"]),
  message: z.string().min(1).max(500),
  expectedValue: primitiveValue.optional(),
  observedValue: primitiveValue.optional(),
  fieldPaths: z.array(z.string().max(200)).max(20).default([])
}).strict();

export const createExtractionSchema = ({ schemaType, specializedKeys = [] }) => z.object({
  schemaType: z.literal(schemaType),
  schemaVersion: z.literal("1.0"),
  commonFields: commonFieldsSchema,
  lineItems: z.array(lineItemSchema).max(env.documentExtraction.maxLineItems).default([]),
  specializedFields: z.object(Object.fromEntries(specializedKeys.map((key) => [key, fieldValueSchema.optional()]))).strict().default({}),
  customFields: z.array(customFieldSchema).max(env.documentExtraction.maxCustomFields).default([]),
  parties: z.array(namedFieldSchema).max(100).default([]),
  dates: z.array(namedFieldSchema).max(100).default([]),
  amounts: z.array(namedFieldSchema).max(100).default([]),
  references: z.array(namedFieldSchema).max(100).default([]),
  validationIssues: z.array(validationIssueInputSchema).max(200).default([]),
  requiresReview: z.boolean().default(false),
  extractionMethod: z.enum(["text_only", "vision_assisted", "vision_primary"]).default("text_only")
}).strict();

export const genericFieldJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["value", "dataType", "status", "evidenceReferences", "warnings"],
  properties: {
    value: { type: ["string", "number", "boolean", "null"] },
    rawValue: { type: ["string", "number", "boolean", "null"] },
    normalizedValue: { type: ["string", "number", "boolean", "null"] },
    dataType: { enum: ["string", "number", "decimal", "date", "currency", "boolean", "identifier", "percentage", "null"] },
    confidence: { type: ["number", "null"], minimum: 0, maximum: 1 },
    confidenceSource: { enum: ["model", "ai_and_evidence", "evidence", "deterministic", "manual", "legacy"] },
    status: { enum: FIELD_STATUS_VALUES },
    evidenceReferences: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: false, required: ["pageNumber", "text"], properties: { pageNumber: { type: "integer", minimum: 1 }, text: { type: "string", maxLength: 1000 } } } },
    warnings: { type: "array", maxItems: 20, items: { type: "string", maxLength: 500 } }
  }
};

const evidenceListJsonSchema = genericFieldJsonSchema.properties.evidenceReferences;
const lineItemJsonSchema = {
  type: "object", additionalProperties: false,
  properties: {
    description: genericFieldJsonSchema, quantity: genericFieldJsonSchema, unitPrice: genericFieldJsonSchema,
    amount: genericFieldJsonSchema, taxRate: genericFieldJsonSchema, categorySuggestion: genericFieldJsonSchema,
    evidenceReferences: evidenceListJsonSchema
  }
};
const customFieldJsonSchema = { type: "object", additionalProperties: false, required: ["label", "key", "field"], properties: { label: { type: "string", maxLength: 200 }, key: { type: "string", pattern: "^[a-z][a-z0-9_]{0,63}$" }, field: genericFieldJsonSchema } };
const namedFieldJsonSchema = { type: "object", additionalProperties: false, required: ["type", "field"], properties: { type: { type: "string", maxLength: 100 }, field: genericFieldJsonSchema } };
const validationIssueJsonSchema = { type: "object", additionalProperties: false, required: ["code", "severity", "message", "fieldPaths"], properties: { code: { type: "string", maxLength: 100 }, severity: { enum: ["low", "medium", "high", "critical"] }, message: { type: "string", maxLength: 500 }, expectedValue: { type: ["string", "number", "boolean", "null"] }, observedValue: { type: ["string", "number", "boolean", "null"] }, fieldPaths: { type: "array", maxItems: 20, items: { type: "string", maxLength: 200 } } } };

export const buildExtractionJsonSchema = ({ schemaType, specializedKeys = [] }) => ({
  type: "object",
  additionalProperties: false,
  required: ["schemaType", "schemaVersion", "commonFields", "lineItems", "specializedFields", "customFields", "parties", "dates", "amounts", "references", "validationIssues", "requiresReview", "extractionMethod"],
  properties: {
    schemaType: { const: schemaType }, schemaVersion: { const: "1.0" },
    commonFields: { type: "object", additionalProperties: false, properties: Object.fromEntries(COMMON_FIELD_KEYS.map((key) => [key, genericFieldJsonSchema])) },
    lineItems: { type: "array", maxItems: env.documentExtraction.maxLineItems, items: lineItemJsonSchema },
    specializedFields: { type: "object", additionalProperties: false, properties: Object.fromEntries(specializedKeys.map((key) => [key, genericFieldJsonSchema])) },
    customFields: { type: "array", maxItems: env.documentExtraction.maxCustomFields, items: customFieldJsonSchema },
    parties: { type: "array", maxItems: 100, items: namedFieldJsonSchema },
    dates: { type: "array", maxItems: 100, items: namedFieldJsonSchema },
    amounts: { type: "array", maxItems: 100, items: namedFieldJsonSchema },
    references: { type: "array", maxItems: 100, items: namedFieldJsonSchema },
    validationIssues: { type: "array", maxItems: 200, items: validationIssueJsonSchema },
    requiresReview: { type: "boolean" }, extractionMethod: { enum: ["text_only", "vision_assisted", "vision_primary"] }
  }
});
