import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);

const { inspectPdfTextLayers } = await import("./pdfTextExtraction.service.js");
const { processCsv, processDocx, processXlsx } = await import("./officeDocumentProcessors.service.js");
const { createOcrClient } = await import("./ocrClient.service.js");
const { determineProcessingOutcome } = await import("./documentQuality.service.js");
const { validateOcrV2Response } = await import("./ocrResponse.schema.js");

const pdf = ({ mixed = false, blank = false, password = "" } = {}) => new Promise((resolve) => {
  const chunks = [];
  const document = new PDFDocument({ autoFirstPage: false, userPassword: password || undefined });
  document.on("data", (chunk) => chunks.push(chunk));
  document.on("end", () => resolve(Buffer.concat(chunks)));
  document.addPage();
  if (!blank) document.fontSize(12).text("Searchable PDF text with enough distinct words to validate this reliable native text layer for an audit document. ".repeat(8));
  if (mixed) document.addPage();
  document.end();
});

const validOutput = ({ confidence = 0.96, quality = 0.92, strategy = "ocr" } = {}) => ({
  schemaVersion: "ocr-v2",
  document: {
    pageCount: 1,
    detectedLanguage: "en",
    processingStrategy: strategy,
    overallConfidence: confidence,
    confidenceSource: strategy === "native_text" ? "native_text_validation" : "paddleocr",
    qualityScore: quality,
    requiresReview: false,
    evidenceType: "physical_page_coordinates"
  },
  pages: [{
    pageNumber: 1, width: 100, height: 100, rotation: 0, strategy, text: "recognized text",
    confidence, confidenceSource: "paddleocr", qualityScore: quality, blocks: [], words: [], qualityIssues: [], preprocessing: {}
  }],
  warnings: [], errors: [], processorMetadata: { processor: "test" }
});

test("searchable, scanned, and mixed PDFs receive page-aware routing", async () => {
  const searchable = await inspectPdfTextLayers(await pdf());
  assert.equal(searchable.requiresOcr, false);
  assert.equal(searchable.pages[0].strategy, "native_text");

  const scanned = await inspectPdfTextLayers(await pdf({ blank: true }));
  assert.equal(scanned.requiresOcr, true);
  assert.equal(scanned.pages[0].strategy, "ocr");

  const mixed = await inspectPdfTextLayers(await pdf({ mixed: true }));
  assert.deepEqual(mixed.pages.map((page) => page.strategy), ["native_text", "ocr"]);
  assert.equal(mixed.processingStrategy, "mixed");
});

test("corrupted and password-protected PDFs fail with stable codes", async () => {
  await assert.rejects(() => inspectPdfTextLayers(Buffer.from("not a pdf")), (error) => error.code === "PDF_CORRUPTED");
  const protectedPdf = await pdf({ password: "secret" });
  await assert.rejects(() => inspectPdfTextLayers(protectedPdf), (error) => error.code === "PDF_PASSWORD_PROTECTED");
});

test("DOCX, XLSX, and CSV native processors preserve logical evidence", async () => {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const docxFixture = path.resolve(currentDir, "../../../node_modules/mammoth/test/test-data/single-paragraph.docx");
  const docx = await processDocx(await fs.readFile(docxFixture));
  assert.equal(docx.document.evidenceType, "logical_document_structure");
  assert.match(docx.pages[0].text, /./);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Invoices");
  sheet.getCell("A1").value = "Invoice";
  sheet.getCell("B1").value = { formula: "1+1", result: 2 };
  sheet.mergeCells("A2:B2");
  const xlsx = await processXlsx(Buffer.from(await workbook.xlsx.writeBuffer()), "audit.xlsx");
  assert.match(xlsx.pages[0].text, /\[Invoices\] A1: Invoice/);
  assert.ok(xlsx.pages[0].blocks.some((block) => block.metadata.logicalReference === "Invoices!B1"));

  const csv = await processCsv(Buffer.from("name;amount\nTaxi;125\nHotel;500\n"));
  assert.equal(csv.processorMetadata.delimiter, ";");
  assert.deepEqual(csv.processorMetadata.headers, ["name", "amount"]);
  assert.ok(csv.pages[0].blocks.some((block) => block.metadata.rowNumber === 2));
});

test("OCR client sends the protected byte upload to /v1/ocr and validates response", async () => {
  let request;
  const client = createOcrClient({
    config: { enabled: true, url: "http://127.0.0.1:8100", token: "t".repeat(40), timeoutMs: 1000, maxRetries: 0 },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify(validOutput()), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const result = await client.process({ buffer: Buffer.from("image bytes"), fileName: "receipt.png", mimeType: "image/png" });
  assert.match(request.url, /\/v1\/ocr$/);
  assert.equal(request.options.headers["X-OCR-Service-Token"], "t".repeat(40));
  assert.equal(result.schemaVersion, "ocr-v2");
  assert.doesNotMatch(JSON.stringify(result), /127\.0\.0\.1|storageKey/);
});

test("OCR timeout and invalid response are classified without leaking upstream content", async () => {
  const timeoutClient = createOcrClient({
    config: { enabled: true, url: "http://127.0.0.1:8100", token: "t".repeat(40), timeoutMs: 20, maxRetries: 0 },
    fetchImpl: async (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("private OCR text"))))
  });
  await assert.rejects(
    () => timeoutClient.process({ buffer: Buffer.from("x"), fileName: "x.png", mimeType: "image/png" }),
    (error) => error.code === "OCR_SERVICE_TIMEOUT" && !error.message.includes("private OCR text")
  );

  const invalidClient = createOcrClient({
    config: { enabled: true, url: "http://127.0.0.1:8100", token: "t".repeat(40), timeoutMs: 1000, maxRetries: 0 },
    fetchImpl: async () => new Response("{\"schemaVersion\":\"bad\",\"secret\":\"OCR content\"}", { status: 200 })
  });
  await assert.rejects(
    () => invalidClient.process({ buffer: Buffer.from("x"), fileName: "x.png", mimeType: "image/png" }),
    (error) => error.code === "OCR_INVALID_RESPONSE" && !error.message.includes("OCR content")
  );
});

test("strict response validation rejects duplicate pages and out-of-bounds boxes", () => {
  const duplicate = validOutput();
  duplicate.document.pageCount = 2;
  duplicate.pages.push({ ...duplicate.pages[0] });
  assert.throws(() => validateOcrV2Response(duplicate));

  const outside = validOutput();
  outside.pages[0].blocks = [{ type: "text", text: "x", confidence: 1, confidenceSource: "paddleocr", boundingBox: { x: 90, y: 90, width: 20, height: 20 }, metadata: {} }];
  assert.throws(() => validateOcrV2Response(outside));
});

test("review policy distinguishes low confidence from critical page failure", () => {
  const low = validOutput({ confidence: 0.72, quality: 0.8 });
  assert.equal(determineProcessingOutcome(low).status, "needs_review");
  const failed = validOutput();
  failed.pages[0].strategy = "failed";
  assert.equal(determineProcessingOutcome(failed).status, "failed");
});
