import { DOCUMENT_ROUTE_TYPES } from "./documentType.constants.js";

const imageExtensions = new Set(["png", "jpg", "jpeg", "webp"]);

export const routeDocument = (documentMetadata = {}) => {
  const extension = String(documentMetadata.extension || "")
    .replace(/^\./, "")
    .toLowerCase();

  if (extension === "pdf") {
    return {
      documentType: DOCUMENT_ROUTE_TYPES.SCANNED_PDF_CANDIDATE,
      processorType: "pdf",
      processingStrategy: "detect_pdf_text_layer",
      requiresOcr: null,
      supported: true
    };
  }

  if (imageExtensions.has(extension)) {
    return {
      documentType: DOCUMENT_ROUTE_TYPES.IMAGE,
      processorType: "image",
      processingStrategy: "image_ocr_adapter_required",
      requiresOcr: true,
      supported: true
    };
  }

  if (["docx", "xlsx", "csv"].includes(extension)) {
    return {
      documentType: DOCUMENT_ROUTE_TYPES[extension.toUpperCase()],
      processorType: extension,
      processingStrategy: `${extension}_parser_not_implemented`,
      requiresOcr: false,
      supported: true
    };
  }

  return {
    documentType: DOCUMENT_ROUTE_TYPES.UNSUPPORTED,
    processorType: "unsupported",
    processingStrategy: "reject",
    requiresOcr: null,
    supported: false
  };
};
