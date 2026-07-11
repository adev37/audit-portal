export const DOCUMENT_ROUTE_TYPES = Object.freeze({
  SEARCHABLE_PDF: "searchable_pdf",
  SCANNED_PDF_CANDIDATE: "scanned_pdf_candidate",
  IMAGE: "image",
  DOCX: "docx",
  XLSX: "xlsx",
  CSV: "csv",
  UNSUPPORTED: "unsupported"
});

export const SUPPORTED_DOCUMENT_EXTENSIONS = Object.freeze([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "docx",
  "xlsx",
  "csv"
]);

export const PREVIEWABLE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/csv"
]);
