import fs from "fs";
import fsPromises from "fs/promises";
import path from "path";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "../../modules/document-processing/documentProcessing.errors.js";

const unsafeKeyError = () =>
  new DocumentProcessingError({
    statusCode: 400,
    code: DOCUMENT_ERROR_CODES.UNSAFE_PATH,
    message: "The document storage key is invalid."
  });

export class LocalStorageAdapter {
  constructor(rootDirectory) {
    this.rootDirectory = path.resolve(rootDirectory);
  }

  resolveStoragePath(storageKey) {
    const key = String(storageKey || "");

    if (
      !key ||
      key.includes("\\") ||
      key.includes("\0") ||
      path.posix.isAbsolute(key) ||
      path.win32.isAbsolute(key)
    ) {
      throw unsafeKeyError();
    }

    const segments = key.split("/");
    if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
      throw unsafeKeyError();
    }

    const resolved = path.resolve(this.rootDirectory, ...segments);
    const rootPrefix = `${this.rootDirectory}${path.sep}`;

    if (!resolved.startsWith(rootPrefix)) {
      throw unsafeKeyError();
    }

    return resolved;
  }

  async saveFile({ storageKey, buffer }) {
    if (!Buffer.isBuffer(buffer)) {
      throw new DocumentProcessingError({
        statusCode: 500,
        code: DOCUMENT_ERROR_CODES.STORAGE_FAILURE,
        message: "The document could not be stored."
      });
    }

    const destination = this.resolveStoragePath(storageKey);
    await fsPromises.mkdir(path.dirname(destination), { recursive: true });
    await fsPromises.writeFile(destination, buffer, { flag: "wx" });
    return { storageKey, sizeBytes: buffer.length };
  }

  getFileStream(storageKey) {
    return fs.createReadStream(this.resolveStoragePath(storageKey));
  }

  async deleteFile(storageKey) {
    try {
      await fsPromises.unlink(this.resolveStoragePath(storageKey));
      return true;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }

  async fileExists(storageKey) {
    try {
      const stat = await fsPromises.stat(this.resolveStoragePath(storageKey));
      return stat.isFile();
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }

  async getFileInfo(storageKey) {
    const stat = await fsPromises.stat(this.resolveStoragePath(storageKey));
    return { sizeBytes: stat.size, modifiedAt: stat.mtime };
  }
}
