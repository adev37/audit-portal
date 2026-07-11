import { PDFParse } from "pdf-parse";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";

const normalize = (text = "") => String(text).replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();

export const analyzePdfTextLayer = (text = "") => {
  const normalized = normalize(text);
  const words = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  const printableRatio = normalized
    ? [...normalized].filter((character) => /[\p{L}\p{N}\p{P}\p{Z}\s]/u.test(character)).length / [...normalized].length
    : 0;
  const uniqueRatio = words.length ? new Set(words.map((word) => word.toLowerCase())).size / words.length : 0;
  const confidence = Math.max(0, Math.min(1,
    0.35 * printableRatio +
    0.25 * Math.min(normalized.length / 300, 1) +
    0.25 * Math.min(words.length / 45, 1) +
    0.15 * Math.min(uniqueRatio / 0.55, 1)
  ));
  return {
    text: normalized,
    characterCount: normalized.length,
    wordCount: words.length,
    printableRatio,
    uniqueWordRatio: uniqueRatio,
    confidence: Number(confidence.toFixed(4)),
    reliable: normalized.length >= 40 && words.length >= 8 && printableRatio >= 0.9 && confidence >= 0.78
  };
};

export const inspectPdfTextLayers = async (buffer) => {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText({ pageJoiner: "" });
    const pages = result.pages.map((page) => ({
      pageNumber: page.num,
      ...analyzePdfTextLayer(page.text),
      strategy: analyzePdfTextLayer(page.text).reliable ? "native_text" : normalize(page.text) ? "hybrid" : "ocr"
    }));
    return {
      pageCount: result.total,
      pages,
      requiresOcr: pages.some((page) => page.strategy !== "native_text"),
      processingStrategy: pages.every((page) => page.strategy === "native_text")
        ? "native_text"
        : pages.every((page) => page.strategy === "ocr") ? "ocr" : "mixed"
    };
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (error?.name === "PasswordException" || message.includes("password")) {
      throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.PDF_PASSWORD_PROTECTED, message: "Password-protected PDFs are not supported." });
    }
    throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.PDF_CORRUPTED, message: "The PDF could not be parsed." });
  } finally {
    await parser.destroy().catch(() => {});
  }
};
