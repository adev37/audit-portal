import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);

const { decryptSecretWithKey, encryptSecretWithKey } = await import("./secretCrypto.js");

test("encrypts and decrypts provider secrets with the dedicated encryption key", () => {
  const dedicatedKey = "d".repeat(40);
  const plaintext = "provider-test-value";

  const encrypted = encryptSecretWithKey(plaintext, dedicatedKey);

  assert.ok(encrypted.encryptedValue);
  assert.notEqual(encrypted.encryptedValue, plaintext);
  assert.equal(decryptSecretWithKey(encrypted, dedicatedKey), plaintext);
});

test("encrypted provider secrets cannot be decrypted with the JWT secret", () => {
  const dedicatedKey = "d".repeat(40);
  const jwtSecret = "w".repeat(40);
  const encrypted = encryptSecretWithKey("provider-test-value", dedicatedKey);

  assert.throws(() => decryptSecretWithKey(encrypted, jwtSecret));
});
