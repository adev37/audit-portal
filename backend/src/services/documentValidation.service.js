import crypto from "crypto";
import path from "path";
import { env } from "../config/env.js";
import { DocumentValidationError } from "../modules/document-processing/documentProcessing.errors.js";

const extensionAliases = new Map([["jpeg", "jpg"]]);
const canonicalExtension = (extension) => extensionAliases.get(extension) || extension;

const mimeTypesByExtension = Object.freeze({
  pdf: new Set(["application/pdf"]),
  png: new Set(["image/png"]),
  jpg: new Set(["image/jpeg", "image/jpg"]),
  webp: new Set(["image/webp"]),
  docx: new Set(["application/vnd.openxmlformats-officedocument.wordprocessingml.document"]),
  xlsx: new Set([
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel"
  ]),
  csv: new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"])
});

export const detectedMimeTypeByExtension = Object.freeze({
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv"
});

const startsWith = (buffer, signature) =>
  buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);

const looksLikeCsvText = (buffer) => {
  if (buffer.includes(0)) return false;

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    if (!text.trim()) return false;
    const controlCharacters = [...text].filter((character) => {
      const code = character.charCodeAt(0);
      return code < 32 && ![9, 10, 13].includes(code);
    }).length;
    return controlCharacters / Math.max(text.length, 1) < 0.01;
  } catch {
    return false;
  }
};

export const detectFileType = (buffer) => {
  if (startsWith(buffer, Buffer.from("%PDF-", "ascii"))) return { extension: "pdf" };
  if (startsWith(buffer, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { extension: "png" };
  }
  if (startsWith(buffer, Buffer.from([0xff, 0xd8, 0xff]))) return { extension: "jpg" };
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { extension: "webp" };
  }

  if (startsWith(buffer, Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    if (buffer.includes(Buffer.from("word/", "utf8"))) return { extension: "docx" };
    if (buffer.includes(Buffer.from("xl/", "utf8"))) return { extension: "xlsx" };
    return { extension: "unsupported" };
  }

  if (looksLikeCsvText(buffer)) return { extension: "csv" };
  return { extension: "unsupported" };
};

export const sanitizeOriginalFileName = (fileName = "document") => {
  const baseName = path.basename(String(fileName).replace(/\\/g, "/"));
  const normalized = baseName.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, "");
  const sanitized = normalized.replace(/[^\p{L}\p{N}._()\- ]/gu, "_").replace(/\s+/g, " ").trim();
  return (sanitized || "document").slice(0, 180);
};

export const validateDocumentFile = (file, options = {}) => {
  const buffer = file?.buffer;
  const maxSizeBytes = options.maxSizeBytes || env.documents.maxUploadSizeBytes;
  const allowedTypes = new Set(options.allowedTypes || env.documents.allowedTypes);
  const originalFileName = sanitizeOriginalFileName(file?.originalname);
  const suppliedExtension = path.extname(originalFileName).slice(1).toLowerCase();

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new DocumentValidationError(`${originalFileName}: zero-byte files are not allowed.`);
  }

  if (buffer.length > maxSizeBytes) {
    throw new DocumentValidationError(
      `${originalFileName}: file exceeds the ${Math.round(maxSizeBytes / 1024 / 1024)}MB upload limit.`
    );
  }

  if (!allowedTypes.has(suppliedExtension)) {
    throw new DocumentValidationError(`${originalFileName}: the file extension is not supported.`);
  }

  const detected = detectFileType(buffer);
  const suppliedCanonical = canonicalExtension(suppliedExtension);
  const detectedCanonical = canonicalExtension(detected.extension);

  if (detectedCanonical === "unsupported") {
    throw new DocumentValidationError(`${originalFileName}: the file signature is unsupported or invalid.`);
  }

  if (suppliedCanonical !== detectedCanonical) {
    throw new DocumentValidationError(
      `${originalFileName}: the file extension does not match the detected file content.`
    );
  }

  const originalMimeType = String(file?.mimetype || "application/octet-stream").toLowerCase();
  const acceptedMimes = mimeTypesByExtension[detectedCanonical] || new Set();
  if (originalMimeType !== "application/octet-stream" && !acceptedMimes.has(originalMimeType)) {
    throw new DocumentValidationError(
      `${originalFileName}: the declared MIME type does not match the detected file content.`
    );
  }

  return {
    buffer,
    originalFileName,
    extension: suppliedExtension,
    canonicalExtension: detectedCanonical,
    sizeBytes: buffer.length,
    originalMimeType,
    detectedMimeType: detectedMimeTypeByExtension[detectedCanonical],
    sha256: crypto.createHash("sha256").update(buffer).digest("hex")
  };
};
