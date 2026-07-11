import { env } from "../../config/env.js";
import { DOCUMENT_ERROR_CODES } from "./documentProcessing.errors.js";

export const determineProcessingOutcome = (result, thresholds = env.ocrService) => {
  const failedPages = result.pages.filter((page) => page.strategy === "failed");
  const plainText = result.pages.map((page) => page.text).join("\n\n").trim();
  if (!plainText) {
    return { status: "failed", code: DOCUMENT_ERROR_CODES.OCR_NO_TEXT_DETECTED, message: "No readable text was detected." };
  }
  if (failedPages.length || result.errors.some((error) => error.code === DOCUMENT_ERROR_CODES.OCR_PAGE_FAILED)) {
    return { status: "failed", code: DOCUMENT_ERROR_CODES.OCR_PAGE_FAILED, message: "One or more pages could not be processed." };
  }
  const criticalQuality = result.pages.some((page) =>
    page.qualityIssues.some((issue) => issue.severity === "critical" || issue.code === "handwriting_suspected")
  );
  const needsReview = result.document.requiresReview || criticalQuality ||
    result.document.overallConfidence < thresholds.autoAcceptConfidence ||
    result.document.qualityScore < thresholds.minQualityScore ||
    result.warnings.length > Math.max(3, result.document.pageCount);
  return needsReview
    ? { status: "needs_review", code: result.document.overallConfidence < thresholds.reviewConfidence ? DOCUMENT_ERROR_CODES.OCR_LOW_CONFIDENCE : "OCR_REVIEW_REQUIRED", message: "Document processing requires review." }
    : { status: "completed", code: "", message: "" };
};
