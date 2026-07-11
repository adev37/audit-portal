import path from "path";
import { fileURLToPath } from "url";
import { env } from "../../config/env.js";
import { LocalStorageAdapter } from "./localStorage.adapter.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
export const backendRoot = path.resolve(currentDirectory, "../../..");
export const configuredUploadRoot = path.isAbsolute(env.storage.uploadDir)
  ? path.resolve(env.storage.uploadDir)
  : path.resolve(backendRoot, env.storage.uploadDir);

if (env.storage.driver !== "local") {
  throw new Error("The configured storage driver is not implemented by this deployment.");
}

export const storageAdapter = new LocalStorageAdapter(configuredUploadRoot);

export const saveFile = (input) => storageAdapter.saveFile(input);
export const getFileStream = (storageKey) => storageAdapter.getFileStream(storageKey);
export const deleteFile = (storageKey) => storageAdapter.deleteFile(storageKey);
export const fileExists = (storageKey) => storageAdapter.fileExists(storageKey);
export const resolveStoragePath = (storageKey) => storageAdapter.resolveStoragePath(storageKey);
