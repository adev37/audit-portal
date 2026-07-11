import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { PDFParse } from "pdf-parse";

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"]);

export class OcrAdapterRequiredError extends Error {
  constructor(message, result) {
    super(message);
    this.name = "OcrAdapterRequiredError";
    this.result = result;
  }
}

const normalizeText = (text = "") => text.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();

const hashBuffer = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const estimateConfidence = (text = "") => {
  const normalized = normalizeText(text);
  if (!normalized) return 0;
  const alphaNumeric = normalized.replace(/[^a-z0-9]/gi, "").length;
  const ratio = alphaNumeric / Math.max(normalized.length, 1);
  return Math.max(0.55, Math.min(0.98, Number((0.75 + ratio * 0.2).toFixed(2))));
};

const createResult = ({
  text = "",
  confidence = 0,
  provider = "Selectable PDF Parser",
  pageCount = 0,
  pages = [],
  detectedDocumentType = "Supporting Document",
  warnings = [],
  contentHash = ""
} = {}) => ({
  text,
  confidence,
  provider,
  pageCount,
  pages,
  detectedDocumentType,
  warnings,
  contentHash
});

const extractTextFromPdf = async (filePath, data) => {
  const parser = new PDFParse({ data });

  try {
    const result = await parser.getText();
    const text = normalizeText(result.text);
    const pageCount = Number(result.totalPages || result.numpages || result.numPages || 0) || (text ? 1 : 0);
    const confidence = estimateConfidence(text);

    if (!text) {
      return createResult({
        provider: "Selectable PDF Parser",
        pageCount,
        pages: [
          {
            pageNumber: 1,
            text: "",
            confidence: 0,
            error: "Pending OCR Adapter Required"
          }
        ],
        warnings: ["No selectable text found. Image-based PDF OCR adapter is required."],
        detectedDocumentType: "Supporting Document",
        contentHash: hashBuffer(data)
      });
    }

    return createResult({
      text,
      confidence,
      provider: "Selectable PDF Parser",
      pageCount,
      pages: [
        {
          pageNumber: 1,
          text,
          confidence,
          error: ""
        }
      ],
      detectedDocumentType: detectDocumentType(text),
      contentHash: hashBuffer(data)
    });
  } finally {
    await parser.destroy();
  }
};

export const extractTextFromFile = async (filePath) => {
  const extension = path.extname(filePath).toLowerCase();
  const data = await fs.readFile(filePath);
  const contentHash = hashBuffer(data);

  if (extension === ".pdf") {
    const result = await extractTextFromPdf(filePath, data);

    if (!result.text) {
      throw new OcrAdapterRequiredError(
        "OCR adapter required: no selectable text was found in this PDF.",
        result
      );
    }

    return result;
  }

  if (imageExtensions.has(extension)) {
    const result = createResult({
      provider: "OCR Adapter Required",
      pageCount: 1,
      pages: [
        {
          pageNumber: 1,
          text: "",
          confidence: 0,
          error: "Pending OCR Adapter Required"
        }
      ],
      detectedDocumentType: "Supporting Document",
      warnings: ["Image OCR is not configured. Install or enable an OCR adapter before processing image files."],
      contentHash
    });

    throw new OcrAdapterRequiredError(
      "OCR adapter required: image OCR is not configured for this file.",
      result
    );
  }

  const result = createResult({
    provider: "OCR Adapter Required",
    pageCount: 0,
    detectedDocumentType: "Supporting Document",
    warnings: ["This file type is not supported by the current OCR service."],
    contentHash
  });

  throw new OcrAdapterRequiredError(
    "OCR adapter required: this file type is not supported by the current OCR service.",
    result
  );
};

export const detectDocumentType = (text = "") => {
  const normalized = text.toLowerCase();

  if (normalized.includes("invoice") || normalized.includes("gstin")) return "Invoice";
  if (normalized.includes("purchase order") || normalized.includes("po number")) return "Purchase Order";
  if (normalized.includes("contract") || normalized.includes("agreement")) return "Contract";
  if (normalized.includes("license") || normalized.includes("licence")) return "License";
  if (normalized.includes("hotel") || normalized.includes("check-in") || normalized.includes("check out")) return "Hotel";
  if (normalized.includes("fuel") || normalized.includes("petrol") || normalized.includes("diesel")) return "Fuel";
  if (normalized.includes("toll") || normalized.includes("fastag")) return "Toll";
  if (normalized.includes("policy") || normalized.includes("procedure")) return "Policy Memo";

  return "Supporting Document";
};
