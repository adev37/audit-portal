import fs from "fs";
import fsPromises from "fs/promises";
import path from "path";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "../modules/document-processing/documentProcessing.errors.js";
import { backendRoot, configuredUploadRoot, storageAdapter } from "./storage/storage.service.js";

const isPathInside = (root, candidate) => {
  const relative = path.relative(root, candidate);
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
};

export const resolveLegacyDocumentPath = (legacyPath) => {
  const rawPath = String(legacyPath || "").trim();
  if (!rawPath || rawPath.includes("\0")) {
    throw new DocumentProcessingError({
      statusCode: 404,
      code: DOCUMENT_ERROR_CODES.FILE_MISSING,
      message: "The document file is unavailable."
    });
  }

  const normalized = rawPath.replace(/[\\/]+/g, path.sep);
  const candidates = path.isAbsolute(normalized)
    ? [path.resolve(normalized)]
    : [path.resolve(backendRoot, normalized), path.resolve(process.cwd(), normalized)];
  const safeCandidate = [...new Set(candidates)].find((candidate) => isPathInside(configuredUploadRoot, candidate));

  if (!safeCandidate) {
    throw new DocumentProcessingError({
      statusCode: 400,
      code: DOCUMENT_ERROR_CODES.UNSAFE_PATH,
      message: "The legacy document path is outside the configured upload directory."
    });
  }

  return safeCandidate;
};

export const resolveDocumentPhysicalPath = (document) => {
  if (document?.storageKey) return storageAdapter.resolveStoragePath(document.storageKey);
  return resolveLegacyDocumentPath(document?.filePath || document?.path);
};

export const getDocumentFileDescriptor = async (document) => {
  const physicalPath = resolveDocumentPhysicalPath(document);

  try {
    const stat = await fsPromises.stat(physicalPath);
    if (!stat.isFile()) throw new Error("Not a regular file");
    return {
      sizeBytes: stat.size,
      stream: document.storageKey
        ? storageAdapter.getFileStream(document.storageKey)
        : fs.createReadStream(physicalPath)
    };
  } catch (error) {
    if (error instanceof DocumentProcessingError) throw error;
    throw new DocumentProcessingError({
      statusCode: 404,
      code: DOCUMENT_ERROR_CODES.FILE_MISSING,
      message: "The document file is unavailable."
    });
  }
};

export const getDocumentBuffer = async (document, maximumBytes) => {
  const descriptor = await getDocumentFileDescriptor(document);
  if (maximumBytes && descriptor.sizeBytes > maximumBytes) {
    throw new DocumentProcessingError({
      statusCode: 413,
      code: "FILE_TOO_LARGE",
      message: "The document exceeds the processing size limit."
    });
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of descriptor.stream) {
    total += chunk.length;
    if (maximumBytes && total > maximumBytes) {
      descriptor.stream.destroy();
      throw new DocumentProcessingError({ statusCode: 413, code: "FILE_TOO_LARGE", message: "The document exceeds the processing size limit." });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
};

export const deleteStoredDocumentFile = async (document) => {
  if (document?.storageKey) return storageAdapter.deleteFile(document.storageKey);

  const safeLegacyPath = resolveLegacyDocumentPath(document?.filePath || document?.path);
  try {
    await fsPromises.unlink(safeLegacyPath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
};
