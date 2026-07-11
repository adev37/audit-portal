import path from "path";
import { env } from "../../config/env.js";
import { getDocumentBuffer } from "../../services/documentFile.service.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";
import { ocrClient } from "./ocrClient.service.js";
import { processCsv, processDocx, processXlsx } from "./officeDocumentProcessors.service.js";
import { inspectPdfTextLayers } from "./pdfTextExtraction.service.js";

const imageExtensions = new Set(["png", "jpg", "jpeg", "webp"]);

export const processDocumentV2 = async ({ document, updateStage, signal, client = ocrClient }) => {
  const extension = String(document.extension || path.extname(document.originalFileName || document.fileName || "").slice(1)).toLowerCase();
  const buffer = await getDocumentBuffer(document, env.documents.maxUploadSizeBytes);
  const fileName = document.originalFileName || document.fileName || `document.${extension}`;
  const mimeType = document.detectedMimeType || document.mimeType || "application/octet-stream";

  await updateStage("analyzing");
  if (extension === "pdf") {
    await updateStage("extracting_native_text");
    const inspection = await inspectPdfTextLayers(buffer);
    if (inspection.pageCount > env.ocrService.maxPages) {
      throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.PAGE_LIMIT_EXCEEDED, message: "The document exceeds the configured page limit." });
    }
    if (inspection.requiresOcr) {
      await updateStage("rendering_pages");
      await updateStage("running_ocr");
    }
    return { output: await client.process({ buffer, fileName, mimeType, signal }), processorType: "pdf", inspection };
  }

  if (imageExtensions.has(extension)) {
    await updateStage("running_ocr");
    return { output: await client.process({ buffer, fileName, mimeType, signal }), processorType: "image" };
  }

  await updateStage("parsing_office_document");
  if (extension === "docx") return { output: await processDocx(buffer), processorType: "docx" };
  if (extension === "xlsx") return { output: await processXlsx(buffer, fileName), processorType: "xlsx" };
  if (extension === "csv") return { output: await processCsv(buffer), processorType: "csv" };

  throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.UNSUPPORTED_DOCUMENT_TYPE, message: "This document type is not supported for processing." });
};
