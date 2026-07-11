const kindPrefixes = Object.freeze({
  financial: "financial",
  legal: "legal",
  general: "general"
});

export const createDocumentAccessId = (kind, documentId) => {
  const prefix = kindPrefixes[kind];
  return prefix && documentId ? `${prefix}_${documentId}` : "";
};

export const serializeDocument = (document, kind) => {
  if (!document) return null;
  const value = typeof document.toObject === "function" ? document.toObject({ transform: false }) : { ...document };

  delete value.filePath;
  delete value.path;
  delete value.storageKey;
  delete value.storedFileName;
  delete value.filename;
  delete value.sha256;

  value.fileName = value.originalFileName || value.fileName || value.originalName || "Document";
  value.originalFileName = value.originalFileName || value.fileName;
  value.sizeBytes = value.sizeBytes || value.size || 0;
  value.accessId = createDocumentAccessId(kind, value._id);
  value.previewUrl = value.accessId ? `/api/documents/${value.accessId}/content` : "";
  value.downloadUrl = value.accessId ? `/api/documents/${value.accessId}/download` : "";
  return value;
};

export const serializeDocuments = (documents, kind) =>
  (documents || []).map((document) => serializeDocument(document, kind));
