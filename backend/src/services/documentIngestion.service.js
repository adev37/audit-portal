import crypto from "crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { Document } from "../models/Document.js";
import { DuplicateDocumentError } from "../modules/document-processing/documentProcessing.errors.js";
import { validateDocumentFile } from "./documentValidation.service.js";
import { storageAdapter } from "./storage/storage.service.js";

const auditSources = Object.freeze({
  financial: { Model: FinancialDocument, namespace: "financial-audits", defaultType: "Supporting Document" },
  legal: { Model: LegalDocument, namespace: "legal-audits", defaultType: "Legal Document" }
});

const safeSegment = (value, fallback) =>
  String(value || fallback)
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .slice(0, 100);

const generatedStorageDetails = ({ namespace, scopeId, extension }) => {
  const storedFileName = `${crypto.randomUUID()}.${extension}`;
  return {
    storedFileName,
    storageKey: `${namespace}/${safeSegment(scopeId, "unscoped")}/${storedFileName}`
  };
};

const allowDuplicateValue = (value) => String(value || "").toLowerCase() === "true";

const lifecycleMetadata = ({ validated, storedFileName, storageKey, user, duplicateOf }) => ({
  fileName: validated.originalFileName,
  filePath: "",
  storageKey,
  originalFileName: validated.originalFileName,
  storedFileName,
  mimeType: validated.detectedMimeType,
  detectedMimeType: validated.detectedMimeType,
  originalMimeType: validated.originalMimeType,
  extension: validated.extension,
  size: validated.sizeBytes,
  sizeBytes: validated.sizeBytes,
  sha256: validated.sha256,
  uploadedBy: user._id,
  uploadedAt: new Date(),
  scanStatus: "not_configured",
  processingStatus: "uploaded",
  processingVersion: env.documents.processingVersion,
  isDuplicate: Boolean(duplicateOf),
  duplicateOf: duplicateOf?._id || duplicateOf || null,
  failureCode: "",
  failureMessage: ""
});

const findAuditDuplicate = (Model, auditId, sha256) =>
  Model.findOne({
    auditId,
    $or: [{ sha256 }, { contentHash: sha256 }]
  }).select("_id sha256 contentHash");

export const ingestAuditDocuments = async ({
  kind,
  audit,
  files,
  user,
  documentType,
  allowDuplicate = false
}) => {
  const source = auditSources[kind];
  if (!source) throw new Error("Unsupported audit document kind");

  const validatedFiles = (files || []).map((file) => validateDocumentFile(file));
  const duplicateAllowed = allowDuplicateValue(allowDuplicate);
  const duplicates = new Map();
  const firstInBatch = new Map();
  const assignedIds = new Map();

  for (const validated of validatedFiles) {
    const batchFirst = firstInBatch.get(validated.sha256);
    const existing = batchFirst || (await findAuditDuplicate(source.Model, audit.auditId, validated.sha256));
    if (existing) {
      duplicates.set(validated, existing);
      if (!duplicateAllowed) throw new DuplicateDocumentError(existing._id || existing);
    }
    if (!batchFirst) {
      const firstRecord = existing || { _id: new mongoose.Types.ObjectId() };
      firstInBatch.set(validated.sha256, firstRecord);
      if (!existing) assignedIds.set(validated, firstRecord._id);
    }
  }

  const savedStorageKeys = [];
  const createdDocumentIds = [];
  const createdDocuments = [];
  const firstCreatedByHash = new Map();

  try {
    for (const validated of validatedFiles) {
      const storage = generatedStorageDetails({
        namespace: source.namespace,
        scopeId: audit.auditId,
        extension: validated.extension
      });
      await storageAdapter.saveFile({ storageKey: storage.storageKey, buffer: validated.buffer });
      savedStorageKeys.push(storage.storageKey);

      const duplicateOf = duplicates.get(validated) || firstCreatedByHash.get(validated.sha256) || null;
      const document = await source.Model.create({
        ...(assignedIds.has(validated) ? { _id: assignedIds.get(validated) } : {}),
        auditId: audit.auditId,
        documentType: documentType || source.defaultType,
        ...lifecycleMetadata({ validated, ...storage, user, duplicateOf }),
        ocrText: "",
        ocrStatus: "Pending",
        ocrConfidence: 0,
        ocrProvider: "",
        pageCount: 0,
        pages: [],
        detectedDocumentType: documentType || source.defaultType,
        contentHash: "",
        processingError: "",
        ocrWarnings: [],
        extractedData: {},
        status: "Uploaded"
      });

      createdDocumentIds.push(document._id);
      createdDocuments.push(document);
      if (!firstCreatedByHash.has(validated.sha256)) firstCreatedByHash.set(validated.sha256, document);
    }

    return createdDocuments;
  } catch (error) {
    await Promise.allSettled(savedStorageKeys.map((storageKey) => storageAdapter.deleteFile(storageKey)));
    if (createdDocumentIds.length) await source.Model.deleteMany({ _id: { $in: createdDocumentIds } });
    throw error;
  }
};

export const ingestStandaloneDocument = async ({ file, user, documentType, allowDuplicate = false }) => {
  const validated = validateDocumentFile(file);
  const existing = await Document.findOne({ uploadedBy: user._id, sha256: validated.sha256 }).select("_id");

  if (existing && !allowDuplicateValue(allowDuplicate)) {
    throw new DuplicateDocumentError(existing._id);
  }

  const storage = generatedStorageDetails({
    namespace: "general-documents",
    scopeId: user._id,
    extension: validated.extension
  });

  await storageAdapter.saveFile({ storageKey: storage.storageKey, buffer: validated.buffer });

  try {
    return await Document.create({
      originalName: validated.originalFileName,
      filename: "",
      path: "",
      documentType: documentType || "Audit Evidence",
      ...lifecycleMetadata({ validated, ...storage, user, duplicateOf: existing })
    });
  } catch (error) {
    await storageAdapter.deleteFile(storage.storageKey).catch(() => {});
    throw error;
  }
};
