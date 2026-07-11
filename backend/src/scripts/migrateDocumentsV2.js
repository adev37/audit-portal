import crypto from "crypto";
import fs from "fs/promises";
import mongoose from "mongoose";
import path from "path";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { Document } from "../models/Document.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { resolveLegacyDocumentPath } from "../services/documentFile.service.js";
import { validateDocumentFile } from "../services/documentValidation.service.js";
import { storageAdapter } from "../services/storage/storage.service.js";

const applyChanges = process.argv.includes("--apply");

const sources = [
  { kind: "financial", Model: FinancialDocument, namespace: "financial-audits", scope: (document) => document.auditId },
  { kind: "legal", Model: LegalDocument, namespace: "legal-audits", scope: (document) => document.auditId },
  { kind: "general", Model: Document, namespace: "general-documents", scope: (document) => document.uploadedBy }
];

const safeSegment = (value) => String(value || "unscoped").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100);

const migrateSource = async (source) => {
  const documents = await source.Model.find({
    $and: [
      { $or: [{ storageKey: { $exists: false } }, { storageKey: "" }] },
      { $or: [{ filePath: { $nin: [null, ""] } }, { path: { $nin: [null, ""] } }] }
    ]
  });
  const summary = { kind: source.kind, discovered: documents.length, migrated: 0, skipped: 0 };

  for (const document of documents) {
    let copiedStorageKey = "";
    try {
      const legacyPath = resolveLegacyDocumentPath(document.filePath || document.path);
      const buffer = await fs.readFile(legacyPath);
      const displayName = document.originalFileName || document.fileName || document.originalName || path.basename(legacyPath);
      const validated = validateDocumentFile({
        buffer,
        originalname: displayName,
        mimetype: document.originalMimeType || document.mimeType || "application/octet-stream"
      });
      const storedFileName = `${crypto.randomUUID()}.${validated.extension}`;
      const storageKey = `${source.namespace}/${safeSegment(source.scope(document))}/${storedFileName}`;

      if (applyChanges) {
        await storageAdapter.saveFile({ storageKey, buffer });
        copiedStorageKey = storageKey;
        await source.Model.updateOne(
          { _id: document._id },
          {
            $set: {
              storageKey,
              storedFileName,
              originalFileName: validated.originalFileName,
              mimeType: validated.detectedMimeType,
              detectedMimeType: validated.detectedMimeType,
              originalMimeType: validated.originalMimeType,
              extension: validated.extension,
              size: validated.sizeBytes,
              sizeBytes: validated.sizeBytes,
              sha256: validated.sha256,
              uploadedAt: document.uploadedAt || document.createdAt || new Date(),
              scanStatus: document.scanStatus || "not_configured",
              processingStatus: document.processingStatus || "uploaded",
              processingVersion: env.documents.processingVersion
            },
            $unset: { filePath: "", path: "" }
          }
        );
        copiedStorageKey = "";
      }

      summary.migrated += 1;
    } catch (error) {
      if (copiedStorageKey) await storageAdapter.deleteFile(copiedStorageKey).catch(() => {});
      summary.skipped += 1;
      console.warn(JSON.stringify({
        event: "document_migration_skipped",
        kind: source.kind,
        documentId: String(document._id),
        code: error.code || "MIGRATION_VALIDATION_FAILED"
      }));
    }
  }

  return summary;
};

const run = async () => {
  await connectDB();
  const summaries = [];
  for (const source of sources) summaries.push(await migrateSource(source));
  console.log(JSON.stringify({ mode: applyChanges ? "apply" : "dry-run", summaries }));
  await mongoose.disconnect();
};

run().catch(async (error) => {
  console.error(JSON.stringify({ event: "document_migration_failed", code: error.code || "MIGRATION_FAILED" }));
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
