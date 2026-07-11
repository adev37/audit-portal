import { pipeline } from "stream/promises";
import { Document } from "../models/Document.js";
import { ROLES } from "../models/User.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "../modules/document-processing/documentProcessing.errors.js";
import { PREVIEWABLE_MIME_TYPES } from "../modules/document-processing/documentType.constants.js";
import { resolveAuthorizedDocument } from "../services/documentAuthorization.service.js";
import { getDocumentFileDescriptor } from "../services/documentFile.service.js";
import { ingestStandaloneDocument } from "../services/documentIngestion.service.js";
import { logDocumentOperation } from "../services/documentLog.service.js";
import { serializeDocument, serializeDocuments } from "../services/documentSerialization.service.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const safeMimeTypes = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv"
]);

const safeFileName = (document) =>
  String(document.originalFileName || document.fileName || document.originalName || "document")
    .replace(/[\r\n"\\/]/g, "_")
    .slice(0, 180);

const contentDisposition = (mode, fileName) => {
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, "_") || "document";
  return `${mode}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

const streamDocument = (mode) =>
  asyncHandler(async (req, res) => {
    const resolved = await resolveAuthorizedDocument({ accessId: req.params.documentId, user: req.user });
    const descriptor = await getDocumentFileDescriptor(resolved.document);
    const requestedMimeType = resolved.document.detectedMimeType || resolved.document.mimeType;
    const mimeType = safeMimeTypes.has(requestedMimeType) ? requestedMimeType : "application/octet-stream";
    const fileName = safeFileName(resolved.document);
    const dispositionMode = mode === "inline" && PREVIEWABLE_MIME_TYPES.has(mimeType) ? "inline" : "attachment";

    res.status(200);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", descriptor.sizeBytes);
    res.setHeader("Content-Disposition", contentDisposition(dispositionMode, fileName));
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    res.setHeader("Content-Security-Policy", "sandbox");

    logDocumentOperation({
      req,
      auditId: resolved.audit?.auditId,
      documentId: resolved.document._id,
      operation: dispositionMode === "inline" ? "preview" : "download"
    });

    try {
      await pipeline(descriptor.stream, res);
    } catch {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      throw new DocumentProcessingError({
        statusCode: 500,
        code: DOCUMENT_ERROR_CODES.STORAGE_FAILURE,
        message: "The document could not be streamed."
      });
    }
  });

export const previewDocumentContent = streamDocument("inline");
export const downloadDocumentContent = streamDocument("attachment");

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "Document file is required");

  const document = await ingestStandaloneDocument({
    file: req.file,
    user: req.user,
    documentType: req.body.documentType,
    allowDuplicate: req.query.allowDuplicate ?? req.body.allowDuplicate
  });

  res.status(201).json({ success: true, document: serializeDocument(document, "general") });
});

export const listDocuments = asyncHandler(async (req, res) => {
  const filter = req.user.role === ROLES.ADMIN ? {} : { uploadedBy: req.user._id };
  const documents = await Document.find(filter).sort({ createdAt: -1 }).populate("uploadedBy", "name role");
  res.json({ success: true, documents: serializeDocuments(documents, "general") });
});
