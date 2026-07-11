import { env } from "../../config/env.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";
import { validateOcrV2Response } from "./ocrResponse.schema.js";

const upstreamCodeMap = Object.freeze({
  PDF_CORRUPTED: DOCUMENT_ERROR_CODES.PDF_CORRUPTED,
  PDF_PASSWORD_PROTECTED: DOCUMENT_ERROR_CODES.PDF_PASSWORD_PROTECTED,
  PAGE_LIMIT_EXCEEDED: DOCUMENT_ERROR_CODES.PAGE_LIMIT_EXCEEDED,
  UNSUPPORTED_DOCUMENT_TYPE: DOCUMENT_ERROR_CODES.UNSUPPORTED_DOCUMENT_TYPE,
  OCR_AUTH_REQUIRED: DOCUMENT_ERROR_CODES.OCR_AUTH_FAILED,
  OCR_AUTH_FAILED: DOCUMENT_ERROR_CODES.OCR_AUTH_FAILED,
  OCR_NO_TEXT_DETECTED: DOCUMENT_ERROR_CODES.OCR_NO_TEXT_DETECTED,
  OCR_PAGE_FAILED: DOCUMENT_ERROR_CODES.OCR_PAGE_FAILED,
  OCR_SERVICE_UNAVAILABLE: DOCUMENT_ERROR_CODES.OCR_SERVICE_UNAVAILABLE
});

const safeMessages = Object.freeze({
  [DOCUMENT_ERROR_CODES.PDF_CORRUPTED]: "The PDF could not be processed.",
  [DOCUMENT_ERROR_CODES.PDF_PASSWORD_PROTECTED]: "Password-protected PDFs are not supported.",
  [DOCUMENT_ERROR_CODES.PAGE_LIMIT_EXCEEDED]: "The document exceeds the configured page limit.",
  [DOCUMENT_ERROR_CODES.UNSUPPORTED_DOCUMENT_TYPE]: "This document type is not supported for OCR.",
  [DOCUMENT_ERROR_CODES.OCR_AUTH_FAILED]: "The OCR service rejected internal authentication.",
  [DOCUMENT_ERROR_CODES.OCR_NO_TEXT_DETECTED]: "No readable text was detected.",
  [DOCUMENT_ERROR_CODES.OCR_PAGE_FAILED]: "One or more pages could not be processed."
});

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const errorFor = (code, statusCode = 502) =>
  new DocumentProcessingError({ statusCode, code, message: safeMessages[code] || "The OCR service could not process this document." });

export const createOcrClient = ({ fetchImpl = globalThis.fetch, config = env.ocrService } = {}) => ({
  async process({ buffer, fileName, mimeType, signal }) {
    if (!config.enabled) {
      throw errorFor(DOCUMENT_ERROR_CODES.OCR_SERVICE_UNAVAILABLE, 503);
    }
    if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > env.documents.maxUploadSizeBytes) {
      throw errorFor(DOCUMENT_ERROR_CODES.UNSUPPORTED_DOCUMENT_TYPE, 422);
    }
    let lastError;
    for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort("timeout"), config.timeoutMs);
      const abortOuter = () => controller.abort("cancelled");
      signal?.addEventListener("abort", abortOuter, { once: true });
      try {
        const form = new FormData();
        form.append("file", new Blob([buffer], { type: mimeType }), fileName);
        const response = await fetchImpl(`${config.url.replace(/\/$/, "")}/v1/ocr`, {
          method: "POST",
          headers: { "X-OCR-Service-Token": config.token },
          body: form,
          signal: controller.signal
        });
        const declaredLength = Number(response.headers?.get?.("content-length") || 0);
        if (declaredLength > 10_000_000) throw errorFor(DOCUMENT_ERROR_CODES.OCR_INVALID_RESPONSE);
        const responseText = await response.text();
        if (responseText.length > 10_000_000) throw errorFor(DOCUMENT_ERROR_CODES.OCR_INVALID_RESPONSE);
        let payload;
        try {
          payload = responseText ? JSON.parse(responseText) : {};
        } catch {
          throw errorFor(DOCUMENT_ERROR_CODES.OCR_INVALID_RESPONSE);
        }
        if (!response.ok) {
          const code = upstreamCodeMap[payload?.code] || (response.status >= 500 ? DOCUMENT_ERROR_CODES.OCR_SERVICE_UNAVAILABLE : DOCUMENT_ERROR_CODES.OCR_INVALID_RESPONSE);
          const failure = errorFor(code, response.status === 401 || response.status === 403 ? 502 : 422);
          failure.retryable = response.status >= 500 || response.status === 429;
          throw failure;
        }
        try {
          return validateOcrV2Response(payload);
        } catch {
          throw errorFor(DOCUMENT_ERROR_CODES.OCR_INVALID_RESPONSE);
        }
      } catch (error) {
        if (controller.signal.aborted) {
          if (signal?.aborted) throw new DocumentProcessingError({ statusCode: 409, code: "PROCESSING_CANCELLED", message: "Document processing was cancelled." });
          lastError = errorFor(DOCUMENT_ERROR_CODES.OCR_SERVICE_TIMEOUT, 504);
          lastError.retryable = true;
        } else if (error instanceof DocumentProcessingError) {
          lastError = error;
        } else {
          lastError = errorFor(DOCUMENT_ERROR_CODES.OCR_SERVICE_UNAVAILABLE, 503);
          lastError.retryable = true;
        }
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abortOuter);
      }
      if (!lastError.retryable || attempt >= config.maxRetries) throw lastError;
      await delay(Math.min(250 * 2 ** attempt, 2000));
    }
    throw lastError || errorFor(DOCUMENT_ERROR_CODES.OCR_SERVICE_UNAVAILABLE, 503);
  },

  async health() {
    if (!config.enabled) return { enabled: false, available: false };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(config.timeoutMs, 5000));
    try {
      const response = await fetchImpl(`${config.url.replace(/\/$/, "")}/ready`, { signal: controller.signal });
      return { enabled: true, available: response.ok };
    } catch {
      return { enabled: true, available: false };
    } finally {
      clearTimeout(timeout);
    }
  }
});

export const ocrClient = createOcrClient();
