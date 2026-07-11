import crypto from "crypto";
import { env } from "../config/env.js";

const algorithm = "aes-256-gcm";

const getKey = (encryptionKey) =>
  crypto
    .createHash("sha256")
    .update(encryptionKey)
    .digest();

export const maskSecret = (value = "") => {
  if (!value) return "";
  if (value.length <= 8) return "********";
  return `${value.slice(0, 4)}${"*".repeat(Math.max(value.length - 8, 8))}${value.slice(-4)}`;
};

export const encryptSecretWithKey = (value = "", encryptionKey = "") => {
  if (!value) return null;
  if (!encryptionKey) {
    throw new Error("AI provider encryption key is required");
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(algorithm, getKey(encryptionKey), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);

  return {
    encryptedValue: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    mask: maskSecret(value)
  };
};

export const decryptSecretWithKey = ({ encryptedValue = "", iv = "", authTag = "" } = {}, encryptionKey = "") => {
  if (!encryptedValue || !iv || !authTag) return "";
  if (!encryptionKey) {
    throw new Error("AI provider encryption key is required");
  }

  const decipher = crypto.createDecipheriv(algorithm, getKey(encryptionKey), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64")),
    decipher.final()
  ]);

  return decrypted.toString("utf8");
};

export const encryptSecret = (value = "") => encryptSecretWithKey(value, env.aiProviderEncryptionKey);

export const decryptSecret = (payload = {}) => decryptSecretWithKey(payload, env.aiProviderEncryptionKey);
