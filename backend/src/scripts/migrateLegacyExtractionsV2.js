import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { DocumentClassification } from "../models/DocumentClassification.js";
import { DocumentExtractionResult } from "../models/DocumentExtractionResult.js";
import { DocumentProcessingResult } from "../models/DocumentProcessingResult.js";
import { documentRegistryForKind } from "../modules/document-processing/documentModelRegistry.service.js";

const apply = process.argv.includes("--apply");
const counts = { scanned: 0, eligible: 0, migrated: 0, existing: 0, skippedWithoutOcrSnapshot: 0 };

const hasLegacy = (document) => document.extractionSource && document.extractionSource !== "None" && document.extractedData && Object.values(document.extractedData).some((value) => Array.isArray(value) ? value.length : Boolean(value));

const migrateKind = async (kind) => {
  const registry = documentRegistryForKind(kind);
  for await (const document of registry.Model.find({}).cursor()) {
    counts.scanned += 1;
    if (!hasLegacy(document)) continue;
    counts.eligible += 1;
    const processingResult = await DocumentProcessingResult.findOne({ documentModel: registry.modelName, documentId: document._id, status: { $in: ["completed", "needs_review", "legacy"] } }).sort({ createdAt: -1 });
    if (!processingResult) { counts.skippedWithoutOcrSnapshot += 1; continue; }
    const existing = await DocumentExtractionResult.exists({ documentModel: registry.modelName, documentId: document._id, processingResultId: processingResult._id, extractionVersion: "legacy" });
    if (existing) { counts.existing += 1; continue; }
    if (!apply) continue;
    let classification = await DocumentClassification.findOne({ documentModel: registry.modelName, documentId: document._id, processingResultId: processingResult._id, classificationVersion: "legacy" });
    classification ||= await DocumentClassification.create({ documentModel: registry.modelName, documentId: document._id, processingResultId: processingResult._id, auditId: document.auditId || "", classificationVersion: "legacy", documentFamily: kind === "legal" ? "legal" : "financial", documentType: "unknown", documentSubtype: "legacy_fixed_form", confidence: 0, alternatives: [], signals: ["Migrated from legacy fixed-form extraction"], source: "manual", requiresReview: true, promptVersion: "legacy" });
    const result = await DocumentExtractionResult.create({ documentModel: registry.modelName, documentId: document._id, auditId: document.auditId || "", processingResultId: processingResult._id, classificationId: classification._id, schemaType: "legacy_fixed_form", schemaVersion: "legacy", extractionVersion: "legacy", status: "legacy", extractionMethod: "legacy", commonFields: {}, lineItems: [], specializedFields: { legacyData: document.extractedData }, customFields: [], parties: [], dates: [], amounts: [], references: [], validationIssues: [{ code: "LEGACY_EXTRACTION", severity: "medium", message: "This result was migrated from the legacy fixed-form extraction and requires review.", fieldPaths: [] }], confidenceSummary: { overall: Number(document.extractionConfidence || 0), source: "legacy" }, requiresReview: true, modelId: document.modelName || "", promptVersion: "legacy", completedAt: document.updatedAt || new Date() });
    await registry.Model.updateOne({ _id: document._id, latestExtractionResult: null }, { $set: { latestExtractionResult: result._id, latestClassification: classification._id } });
    counts.migrated += 1;
  }
};

try {
  await connectDB();
  await migrateKind("financial"); await migrateKind("legal"); await migrateKind("general");
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...counts }));
} catch { console.error("Legacy extraction migration failed."); process.exitCode = 1; }
finally { await mongoose.disconnect(); }

