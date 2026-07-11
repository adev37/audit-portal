import { z } from "zod";
import { env } from "../../config/env.js";

const boundingBox = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(0),
  height: z.number().int().min(0)
}).strict();

const evidence = z.object({
  type: z.string().max(50),
  text: z.string().max(20_000),
  confidence: z.number().min(0).max(1),
  confidenceSource: z.string().max(100),
  boundingBox: boundingBox.nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).default({})
}).strict();

const qualityIssue = z.object({
  code: z.string().max(100),
  severity: z.enum(["low", "medium", "high", "critical"]),
  message: z.string().max(500)
}).strict();

const page = z.object({
  pageNumber: z.number().int().min(1),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  rotation: z.number().min(-360).max(360),
  strategy: z.enum(["native_text", "ocr", "hybrid", "empty", "failed", "logical_structure"]),
  text: z.string().max(200_000),
  confidence: z.number().min(0).max(1),
  confidenceSource: z.string().max(100),
  qualityScore: z.number().min(0).max(1),
  blocks: z.array(evidence).max(5_000),
  words: z.array(evidence).max(20_000),
  qualityIssues: z.array(qualityIssue).max(100),
  preprocessing: z.record(z.string(), z.unknown()).default({})
}).strict().superRefine((value, ctx) => {
  if (!value.width || !value.height) return;
  [...value.blocks, ...value.words].forEach((item, index) => {
    const box = item.boundingBox;
    if (box && (box.x + box.width > value.width || box.y + box.height > value.height)) {
      ctx.addIssue({ code: "custom", path: ["evidence", index, "boundingBox"], message: "Bounding box exceeds page dimensions" });
    }
  });
});

const message = z.object({
  code: z.string().max(100),
  message: z.string().max(500),
  pageNumber: z.number().int().min(1).nullable().optional()
}).strict();

export const ocrV2ResponseSchema = z.object({
  schemaVersion: z.literal("ocr-v2"),
  document: z.object({
    pageCount: z.number().int().min(0).max(env.ocrService.maxPages),
    detectedLanguage: z.string().max(50),
    processingStrategy: z.string().max(100),
    overallConfidence: z.number().min(0).max(1),
    confidenceSource: z.string().max(100),
    qualityScore: z.number().min(0).max(1),
    requiresReview: z.boolean(),
    evidenceType: z.enum(["physical_page_coordinates", "logical_document_structure"])
  }).strict(),
  pages: z.array(page).max(env.ocrService.maxPages),
  warnings: z.array(message).max(1_000),
  errors: z.array(message).max(1_000),
  processorMetadata: z.record(z.string(), z.unknown())
}).strict().superRefine((value, ctx) => {
  if (value.document.pageCount !== value.pages.length) {
    ctx.addIssue({ code: "custom", path: ["document", "pageCount"], message: "Page count does not match page records" });
  }
  const pageNumbers = value.pages.map((item) => item.pageNumber);
  if (new Set(pageNumbers).size !== pageNumbers.length || pageNumbers.some((number) => number > value.document.pageCount)) {
    ctx.addIssue({ code: "custom", path: ["pages"], message: "Page numbers must be unique and within the declared page count" });
  }
  if (JSON.stringify(value.processorMetadata).length > 100_000) {
    ctx.addIssue({ code: "custom", path: ["processorMetadata"], message: "Processor metadata is too large" });
  }
});

export const validateOcrV2Response = (value) => ocrV2ResponseSchema.parse(value);
