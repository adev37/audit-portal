import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Document } from "../models/Document.js";
import { DocumentProcessingPage } from "../models/DocumentProcessingPage.js";
import { DocumentProcessingResult } from "../models/DocumentProcessingResult.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { LegalDocument } from "../models/LegalDocument.js";

const apply = process.argv.includes("--apply");
const sources = [
  { Model: FinancialDocument, documentModel: "FinancialDocument" },
  { Model: LegalDocument, documentModel: "LegalDocument" },
  { Model: Document, documentModel: "Document" }
];

const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0));

const migrate = async () => {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10_000 });
  const counts = { scanned: 0, eligible: 0, existing: 0, createdResults: 0, createdPages: 0, errors: 0 };

  for (const source of sources) {
    const cursor = source.Model.find({
      $or: [
        { ocrText: { $type: "string", $ne: "" } },
        { ocrStatus: { $in: ["Completed", "Needs Review", "Low Quality"] } },
        { "pages.0": { $exists: true } }
      ]
    }).select("_id auditId ocrText ocrStatus ocrConfidence pageCount pages processedAt createdAt").lean().cursor();

    for await (const document of cursor) {
      counts.scanned += 1;
      const existing = await DocumentProcessingResult.exists({
        documentModel: source.documentModel,
        documentId: document._id,
        processingVersion: "legacy"
      });
      if (existing) { counts.existing += 1; continue; }
      counts.eligible += 1;
      if (!apply) continue;

      try {
        const legacyPages = Array.isArray(document.pages) ? document.pages : [];
        const plainText = String(document.ocrText || legacyPages.map((page) => page?.text || "").join("\n\n")).slice(0, 2_000_000);
        const confidence = clamp(document.ocrConfidence);
        const result = await DocumentProcessingResult.create({
          documentModel: source.documentModel,
          documentId: document._id,
          auditId: document.auditId || "",
          processingVersion: "legacy",
          schemaVersion: "legacy-summary-v1",
          status: "legacy",
          processorType: "legacy",
          processingStrategy: "legacy_summary",
          evidenceType: "legacy_summary",
          startedAt: document.processedAt || document.createdAt,
          completedAt: document.processedAt || document.createdAt,
          overallConfidence: confidence,
          confidenceSource: "legacy",
          qualityScore: confidence,
          requiresReview: ["Needs Review", "Low Quality"].includes(document.ocrStatus),
          pageCount: Number(document.pageCount) || legacyPages.length,
          plainText,
          warnings: [{ code: "LEGACY_OCR_RESULT", message: "This summary was migrated from legacy OCR fields." }],
          errors: [],
          processorMetadata: { migratedWithoutReprocessing: true },
          ocrEngine: "legacy",
          ocrEngineVersion: "unknown"
        });
        counts.createdResults += 1;

        const pages = legacyPages.slice(0, 500).map((page, index) => ({
          resultId: result._id,
          documentId: document._id,
          pageNumber: index + 1,
          width: 0,
          height: 0,
          strategy: page?.error ? "failed" : "logical_structure",
          text: String(page?.text || "").slice(0, 200_000),
          confidence: clamp(page?.confidence ?? confidence),
          confidenceSource: "legacy",
          qualityScore: clamp(page?.confidence ?? confidence),
          qualityIssues: page?.error ? [{ code: "OCR_PAGE_FAILED", severity: "high", message: "Legacy page processing failed." }] : [],
          blocks: [],
          words: [],
          preprocessing: {}
        }));
        if (pages.length) {
          await DocumentProcessingPage.insertMany(pages);
          counts.createdPages += pages.length;
        }
      } catch {
        counts.errors += 1;
        const failedResult = await DocumentProcessingResult.findOne({ documentModel: source.documentModel, documentId: document._id, processingVersion: "legacy" }).select("_id").lean();
        if (failedResult) await DocumentProcessingPage.deleteMany({ resultId: failedResult._id });
        await DocumentProcessingResult.deleteOne({ documentModel: source.documentModel, documentId: document._id, processingVersion: "legacy" });
      }
    }
  }

  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...counts }));
};

migrate()
  .catch(() => {
    console.error("Legacy OCR migration failed. No document contents or paths were logged.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
