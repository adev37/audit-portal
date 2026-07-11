import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);

const { validateDocumentFile } = await import("./documentValidation.service.js");

const pdfBuffer = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF", "ascii");

test("MIME or extension mismatch is rejected", () => {
  assert.throws(
    () => validateDocumentFile({ originalname: "invoice.png", mimetype: "image/png", buffer: pdfBuffer }),
    /does not match/
  );

  assert.throws(
    () => validateDocumentFile({ originalname: "invoice.pdf", mimetype: "image/png", buffer: pdfBuffer }),
    /MIME type does not match/
  );
});

test("zero-byte files are rejected", () => {
  assert.throws(
    () => validateDocumentFile({ originalname: "empty.pdf", mimetype: "application/pdf", buffer: Buffer.alloc(0) }),
    /zero-byte/
  );
});

test("unsupported extensions are rejected", () => {
  assert.throws(
    () => validateDocumentFile({ originalname: "payload.exe", mimetype: "application/octet-stream", buffer: pdfBuffer }),
    /extension is not supported/
  );
});

test("SHA-256 and authoritative detected MIME metadata are produced", () => {
  const result = validateDocumentFile({
    originalname: "../unsafe invoice.pdf",
    mimetype: "application/pdf",
    buffer: pdfBuffer
  });

  assert.equal(result.sha256.length, 64);
  assert.equal(result.detectedMimeType, "application/pdf");
  assert.equal(result.sizeBytes, pdfBuffer.length);
  assert.equal(result.originalFileName, "unsafe invoice.pdf");
});
