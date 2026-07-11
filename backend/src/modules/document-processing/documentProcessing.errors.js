export const DOCUMENT_ERROR_CODES = Object.freeze({
  INVALID_ACCESS_ID: "DOCUMENT_INVALID_ACCESS_ID",
  NOT_FOUND: "DOCUMENT_NOT_FOUND",
  FORBIDDEN: "DOCUMENT_FORBIDDEN",
  UNSAFE_PATH: "DOCUMENT_UNSAFE_PATH",
  FILE_MISSING: "DOCUMENT_FILE_MISSING",
  STORAGE_FAILURE: "DOCUMENT_STORAGE_FAILURE",
  VALIDATION_FAILED: "DOCUMENT_VALIDATION_FAILED",
  DUPLICATE: "DOCUMENT_DUPLICATE",
  UNSUPPORTED_DOCUMENT_TYPE: "UNSUPPORTED_DOCUMENT_TYPE",
  FILE_NOT_FOUND: "FILE_NOT_FOUND",
  PDF_CORRUPTED: "PDF_CORRUPTED",
  PDF_PASSWORD_PROTECTED: "PDF_PASSWORD_PROTECTED",
  PAGE_LIMIT_EXCEEDED: "PAGE_LIMIT_EXCEEDED",
  OCR_SERVICE_UNAVAILABLE: "OCR_SERVICE_UNAVAILABLE",
  OCR_SERVICE_TIMEOUT: "OCR_SERVICE_TIMEOUT",
  OCR_AUTH_FAILED: "OCR_AUTH_FAILED",
  OCR_INVALID_RESPONSE: "OCR_INVALID_RESPONSE",
  OCR_NO_TEXT_DETECTED: "OCR_NO_TEXT_DETECTED",
  OCR_LOW_CONFIDENCE: "OCR_LOW_CONFIDENCE",
  OCR_PAGE_FAILED: "OCR_PAGE_FAILED",
  OFFICE_PARSE_FAILED: "OFFICE_PARSE_FAILED",
  PROCESSING_ALREADY_ACTIVE: "PROCESSING_ALREADY_ACTIVE",
  PROCESSING_VERSION_CONFLICT: "PROCESSING_VERSION_CONFLICT"
});

export class DocumentProcessingError extends Error {
  constructor({ statusCode = 500, code, message, details } = {}) {
    super(message || "Document processing failed");
    this.name = "DocumentProcessingError";
    this.statusCode = statusCode;
    this.code = code || DOCUMENT_ERROR_CODES.STORAGE_FAILURE;
    this.details = details;
  }
}

export class DocumentValidationError extends DocumentProcessingError {
  constructor(message, details) {
    super({
      statusCode: 400,
      code: DOCUMENT_ERROR_CODES.VALIDATION_FAILED,
      message,
      details
    });
  }
}

export class DuplicateDocumentError extends DocumentProcessingError {
  constructor(duplicateOfDocumentId) {
    super({
      statusCode: 409,
      code: DOCUMENT_ERROR_CODES.DUPLICATE,
      message: "An identical document already exists in this audit.",
      details: {
        isDuplicate: true,
        duplicateOfDocumentId: String(duplicateOfDocumentId)
      }
    });
  }
}
