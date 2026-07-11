import test from "node:test";
import assert from "node:assert/strict";
import { routeDocument } from "./documentRouter.service.js";

test("PDF routing requires text-layer detection and does not assume OCR state", () => {
  assert.deepEqual(routeDocument({ extension: "pdf" }), {
    documentType: "scanned_pdf_candidate",
    processorType: "pdf",
    processingStrategy: "detect_pdf_text_layer",
    requiresOcr: null,
    supported: true
  });
});

test("foundation formats route without claiming their processors are implemented", () => {
  assert.equal(routeDocument({ extension: "webp" }).documentType, "image");
  assert.equal(routeDocument({ extension: "docx" }).processingStrategy, "docx_parser_not_implemented");
  assert.equal(routeDocument({ extension: "exe" }).supported, false);
});
