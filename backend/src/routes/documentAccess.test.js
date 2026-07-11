import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";

const uploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), "audit-doc-access-"));
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);
process.env.UPLOAD_DIR = uploadRoot;
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = "true";

const [{ MongoMemoryServer }, mongooseModule, jwtModule] = await Promise.all([
  import("mongodb-memory-server"),
  import("mongoose"),
  import("jsonwebtoken")
]);
const mongoose = mongooseModule.default;
const jwt = jwtModule.default;
const { app } = await import("../app.js");
const { FinancialAudit } = await import("../models/FinancialAudit.js");
const { FinancialDocument } = await import("../models/FinancialDocument.js");
const { User, ROLES } = await import("../models/User.js");
const { ingestAuditDocuments } = await import("../services/documentIngestion.service.js");
const { storageAdapter } = await import("../services/storage/storage.service.js");
const { DocumentProcessingJob } = await import("../models/DocumentProcessingJob.js");
const { DocumentProcessingPage } = await import("../models/DocumentProcessingPage.js");
const { DocumentProcessingResult } = await import("../models/DocumentProcessingResult.js");
const { DocumentExtractionJob } = await import("../models/DocumentExtractionJob.js");
const { DocumentExtractionResult } = await import("../models/DocumentExtractionResult.js");
const { DocumentClassification } = await import("../models/DocumentClassification.js");
const { AIProvider } = await import("../models/AIProvider.js");
const { encryptSecret } = await import("../utils/secretCrypto.js");
const { callStructuredTask } = await import("../modules/document-extraction/structuredAiClient.service.js");
const {
  kickDocumentProcessingWorker,
  claimNextProcessingJob,
  recoverStaleProcessingJobs,
  runProcessingWorkerOnce,
  stopDocumentProcessingWorker
} = await import("../modules/document-processing/documentProcessingWorker.service.js");
const { claimNextExtractionJob, executeExtractionJob } = await import("../modules/document-extraction/documentExtractionWorker.service.js");
const { retryExtractionJob } = await import("../modules/document-extraction/documentExtractionJob.service.js");
const { DocumentExtractionError, EXTRACTION_ERROR_CODES } = await import("../modules/document-extraction/documentExtraction.errors.js");

let mongoServer;
let server;
let baseUrl;
let owner;
let stranger;
let audit;
let document;
const pdfBuffer = Buffer.from("%PDF-1.4\nsecure audit evidence\n%%EOF", "ascii");

const authHeaders = (user) => ({
  Cookie: `accessToken=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1h" })}`
});

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  [owner, stranger] = await User.create([
    { name: "Owner", email: "owner@example.test", password: "password123", role: ROLES.AUDITOR },
    { name: "Stranger", email: "stranger@example.test", password: "password123", role: ROLES.AUDITOR }
  ]);
  audit = await FinancialAudit.create({
    auditId: "FIN-TEST-001",
    companyName: "Owner Company",
    branch: "HQ",
    employeeName: "Employee",
    department: "Finance",
    claimMonth: "2026-07",
    auditType: "Expense",
    createdBy: owner._id
  });
  [document] = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files: [{ originalname: "evidence.pdf", mimetype: "application/pdf", buffer: pdfBuffer }],
    user: owner,
    documentType: "Invoice"
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  await fs.rm(uploadRoot, { recursive: true, force: true });
});

test("unauthenticated document preview is rejected", async () => {
  const response = await fetch(`${baseUrl}/api/documents/financial_${document._id}/content`);
  assert.equal(response.status, 401);
});

test("the legacy public uploads URL is not served", async () => {
  const response = await fetch(`${baseUrl}/uploads/financial-audits/${audit.auditId}/anything.pdf`);
  assert.equal(response.status, 404);
});

test("unauthorized users cannot access another audit document", async () => {
  const response = await fetch(`${baseUrl}/api/documents/financial_${document._id}/content`, {
    headers: authHeaders(stranger)
  });
  assert.equal(response.status, 403);
});

test("authorized preview streams bytes with safe inline headers", async () => {
  const response = await fetch(`${baseUrl}/api/documents/financial_${document._id}/content`, {
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /^inline;/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBuffer);
});

test("authorized download streams bytes as an attachment", async () => {
  const response = await fetch(`${baseUrl}/api/documents/financial_${document._id}/download`, {
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /^attachment;/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBuffer);
});

test("duplicate upload is rejected unless allowDuplicate is explicit, and SHA-256 is stored", async () => {
  assert.equal(document.sha256.length, 64);
  await assert.rejects(
    () => ingestAuditDocuments({
      kind: "financial",
      audit,
      files: [{ originalname: "copy.pdf", mimetype: "application/pdf", buffer: pdfBuffer }],
      user: owner
    }),
    (error) => error.statusCode === 409 && error.details.isDuplicate === true
  );

  const [allowed] = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files: [{ originalname: "allowed-copy.pdf", mimetype: "application/pdf", buffer: pdfBuffer }],
    user: owner,
    allowDuplicate: true
  });
  assert.equal(allowed.isDuplicate, true);
  assert.equal(String(allowed.duplicateOf), String(document._id));
});

test("duplicate upload endpoint returns the documented HTTP 409 result", async () => {
  const form = new FormData();
  form.append("documentType", "Invoice");
  form.append("documents", new Blob([pdfBuffer], { type: "application/pdf" }), "http-copy.pdf");
  const response = await fetch(`${baseUrl}/api/financial-audits/${audit.auditId}/documents`, {
    method: "POST",
    headers: authHeaders(owner),
    body: form
  });
  const body = await response.json();
  assert.equal(response.status, 409);
  assert.equal(body.isDuplicate, true);
  assert.match(body.duplicateOfDocumentId, /^[a-f\d]{24}$/);
  assert.equal(body.message, "An identical document already exists in this audit.");
});

test("legacy filePath records remain readable only inside the configured upload root", async () => {
  const legacyPath = path.join(uploadRoot, "documents", "legacy.pdf");
  await fs.mkdir(path.dirname(legacyPath), { recursive: true });
  await fs.writeFile(legacyPath, pdfBuffer);
  const legacy = await FinancialDocument.create({
    auditId: audit.auditId,
    documentType: "Legacy",
    fileName: "legacy.pdf",
    filePath: legacyPath,
    mimeType: "application/pdf",
    size: pdfBuffer.length
  });

  const response = await fetch(`${baseUrl}/api/documents/financial_${legacy._id}/content`, {
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBuffer);
});

test("document APIs never return physical storage paths", async () => {
  const response = await fetch(`${baseUrl}/api/financial-audits/${audit.auditId}`, {
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 200);
  const bodyText = await response.text();
  assert.doesNotMatch(bodyText, /filePath|storageKey|storedFileName/);
  assert.doesNotMatch(bodyText, new RegExp(uploadRoot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("unsafe legacy paths are rejected and cannot be deleted", async () => {
  const outsidePath = path.join(path.dirname(uploadRoot), "outside-audit-document.pdf");
  await fs.writeFile(outsidePath, "remain");
  const unsafe = await FinancialDocument.create({
    auditId: audit.auditId,
    documentType: "Unsafe Legacy",
    fileName: "outside.pdf",
    filePath: outsidePath,
    mimeType: "application/pdf",
    size: 6
  });

  const response = await fetch(`${baseUrl}/api/documents/financial_${unsafe._id}/content`, {
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 400);
  assert.equal(await fs.readFile(outsidePath, "utf8"), "remain");

  const deleteResponse = await fetch(
    `${baseUrl}/api/financial-audits/${audit.auditId}/documents/${unsafe._id}`,
    { method: "DELETE", headers: authHeaders(owner) }
  );
  assert.equal(deleteResponse.status, 200);
  assert.equal(await fs.readFile(outsidePath, "utf8"), "remain");
  await fs.rm(outsidePath, { force: true });
});

test("storage key traversal cannot escape through the shared adapter", () => {
  assert.throws(() => storageAdapter.resolveStoragePath("financial-audits/../../outside.pdf"), /invalid/);
});

test("processing endpoints enforce authentication, audit authorization, and server idempotency", async () => {
  const endpoint = `${baseUrl}/api/documents/financial_${document._id}/process`;
  assert.equal((await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 401);
  assert.equal((await fetch(endpoint, { method: "POST", headers: { ...authHeaders(stranger), "content-type": "application/json" }, body: "{}" })).status, 403);

  const [firstResponse, secondResponse] = await Promise.all([
    fetch(endpoint, { method: "POST", headers: { ...authHeaders(owner), "content-type": "application/json" }, body: "{}" }),
    fetch(endpoint, { method: "POST", headers: { ...authHeaders(owner), "content-type": "application/json" }, body: "{}" })
  ]);
  assert.equal(firstResponse.status, 202);
  assert.equal(secondResponse.status, 202);
  const [first, second] = await Promise.all([firstResponse.json(), secondResponse.json()]);
  assert.equal(first.jobId, second.jobId);
  assert.equal(await DocumentProcessingJob.countDocuments({ documentId: document._id, status: { $in: ["queued", "processing"] } }), 1);
  assert.equal(kickDocumentProcessingWorker(), false, "test environment must not start the worker implicitly");

  const strangerJob = await fetch(`${baseUrl}/api/document-processing/jobs/${first.jobId}`, { headers: authHeaders(stranger) });
  assert.equal(strangerJob.status, 403);
});

test("an atomic claim permits only one worker to acquire a queued job", async () => {
  const [left, right] = await Promise.all([claimNextProcessingJob(), claimNextProcessingJob()]);
  assert.equal([left, right].filter(Boolean).length, 1);
  const claimed = left || right;
  await DocumentProcessingJob.updateOne({ _id: claimed._id }, { $set: { status: "failed", stage: "failed", errorCode: "TEST", errorMessage: "Test cleanup" }, $unset: { activeKey: "", lockedAt: "", lockedBy: "" } });
});

test("authorized result and bounded page APIs work while unrelated users are rejected", async () => {
  const result = await DocumentProcessingResult.create({
    documentModel: "FinancialDocument",
    documentId: document._id,
    auditId: audit.auditId,
    processingVersion: "test-result-v2",
    schemaVersion: "ocr-v2",
    status: "completed",
    processorType: "pdf",
    processingStrategy: "native_text",
    overallConfidence: 0.98,
    confidenceSource: "native_text_validation",
    qualityScore: 0.95,
    pageCount: 1,
    plainText: "private evidence text"
  });
  await DocumentProcessingPage.create({
    resultId: result._id,
    documentId: document._id,
    pageNumber: 1,
    width: 100,
    height: 100,
    strategy: "native_text",
    text: "private evidence text",
    confidence: 0.98,
    confidenceSource: "native_text_validation",
    qualityScore: 0.95
  });

  const pagesUrl = `${baseUrl}/api/documents/financial_${document._id}/processing/pages?resultId=${result._id}&limit=1`;
  assert.equal((await fetch(pagesUrl, { headers: authHeaders(stranger) })).status, 403);
  const response = await fetch(pagesUrl, { headers: authHeaders(owner) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.items[0].text, "private evidence text");
  assert.doesNotMatch(JSON.stringify(body), /storageKey|filePath|OCR_SERVICE_TOKEN/);
});

test("stale locks are recovered and exhausted jobs leave compatible failure statuses", async () => {
  const staleDate = new Date(Date.now() - 10 * 60 * 1000);
  const recoverable = await DocumentProcessingJob.create({
    documentModel: "FinancialDocument",
    documentId: document._id,
    auditId: audit.auditId,
    status: "processing",
    stage: "running_ocr",
    attempt: 1,
    maxAttempts: 3,
    lockedAt: staleDate,
    lockedBy: "stale-worker",
    activeKey: `recoverable:${document._id}`,
    idempotencyKey: `recoverable:${document._id}`,
    processingVersion: "recoverable-v2",
    baseProcessingVersion: "v2"
  });
  const exhausted = await DocumentProcessingJob.create({
    documentModel: "FinancialDocument",
    documentId: document._id,
    auditId: audit.auditId,
    status: "processing",
    stage: "running_ocr",
    attempt: 3,
    maxAttempts: 3,
    lockedAt: staleDate,
    lockedBy: "dead-worker",
    activeKey: `exhausted:${document._id}`,
    idempotencyKey: `exhausted:${document._id}`,
    processingVersion: "exhausted-v2",
    baseProcessingVersion: "v2"
  });
  await recoverStaleProcessingJobs();
  assert.equal((await DocumentProcessingJob.findById(recoverable._id)).status, "queued");
  const failedJob = await DocumentProcessingJob.findById(exhausted._id);
  assert.equal(failedJob.status, "failed");
  assert.equal(failedJob.errorCode, "PROCESSING_LOCK_EXPIRED");
  const refreshed = await FinancialDocument.findById(document._id);
  assert.equal(refreshed.processingStatus, "failed");
  assert.equal(refreshed.ocrStatus, "Failed");
});

test("graceful worker shutdown waits for active persistence instead of stranding the job", async () => {
  const recoverable = await DocumentProcessingJob.findOne({ processingVersion: "recoverable-v2" });
  assert.equal(recoverable.status, "queued");
  const processor = async () => {
    await new Promise((resolve) => setTimeout(resolve, 75));
    return {
      processorType: "pdf",
      output: {
        schemaVersion: "ocr-v2",
        document: {
          pageCount: 1,
          detectedLanguage: "en",
          processingStrategy: "native_text",
          overallConfidence: 0.99,
          confidenceSource: "native_text_validation",
          qualityScore: 0.99,
          requiresReview: false,
          evidenceType: "physical_page_coordinates"
        },
        pages: [{
          pageNumber: 1,
          width: 100,
          height: 100,
          rotation: 0,
          strategy: "native_text",
          text: "graceful shutdown evidence",
          confidence: 0.99,
          confidenceSource: "native_text_validation",
          qualityScore: 0.99,
          qualityIssues: [],
          blocks: [],
          words: [],
          preprocessing: {}
        }],
        warnings: [],
        errors: [],
        processorMetadata: { processor: "test" }
      }
    };
  };
  const run = runProcessingWorkerOnce(processor);
  await new Promise((resolve) => setTimeout(resolve, 10));
  await stopDocumentProcessingWorker();
  assert.equal(await run, true);
  assert.equal((await DocumentProcessingJob.findById(recoverable._id)).status, "completed");
});

test("document deletion removes processing jobs, results, and page evidence", async () => {
  const cleanupPath = path.join(uploadRoot, "documents", "cleanup.pdf");
  await fs.mkdir(path.dirname(cleanupPath), { recursive: true });
  await fs.writeFile(cleanupPath, pdfBuffer);
  const cleanupDocument = await FinancialDocument.create({
    auditId: audit.auditId,
    documentType: "Cleanup",
    fileName: "cleanup.pdf",
    filePath: cleanupPath,
    mimeType: "application/pdf",
    size: pdfBuffer.length
  });
  const cleanupResult = await DocumentProcessingResult.create({
    documentModel: "FinancialDocument",
    documentId: cleanupDocument._id,
    auditId: audit.auditId,
    processingVersion: "cleanup-v2",
    schemaVersion: "ocr-v2",
    status: "completed",
    processorType: "pdf",
    processingStrategy: "native_text",
    pageCount: 1
  });
  await DocumentProcessingPage.create({
    resultId: cleanupResult._id,
    documentId: cleanupDocument._id,
    pageNumber: 1,
    strategy: "native_text"
  });
  await DocumentProcessingJob.create({
    documentModel: "FinancialDocument",
    documentId: cleanupDocument._id,
    auditId: audit.auditId,
    status: "completed",
    stage: "completed",
    idempotencyKey: `cleanup:${cleanupDocument._id}`,
    processingVersion: "cleanup-v2",
    baseProcessingVersion: "v2",
    resultId: cleanupResult._id
  });
  const response = await fetch(`${baseUrl}/api/financial-audits/${audit.auditId}/documents/${cleanupDocument._id}`, {
    method: "DELETE",
    headers: authHeaders(owner)
  });
  assert.equal(response.status, 200);
  assert.equal(await DocumentProcessingJob.countDocuments({ documentId: cleanupDocument._id }), 0);
  assert.equal(await DocumentProcessingResult.countDocuments({ documentId: cleanupDocument._id }), 0);
  assert.equal(await DocumentProcessingPage.countDocuments({ documentId: cleanupDocument._id }), 0);
});

test("extraction APIs authorize access, deduplicate clicks, persist results, and preserve prior success on failed rerun", async () => {
  const extractionDocument = await FinancialDocument.create({ auditId: audit.auditId, documentType: "Receipt", fileName: "water-receipt.png", mimeType: "image/png", size: 100, processingStatus: "completed", ocrStatus: "Completed", ocrText: "RECEIPT Water Bottle Total 40.00" });
  const processingResult = await DocumentProcessingResult.create({ documentModel: "FinancialDocument", documentId: extractionDocument._id, auditId: audit.auditId, processingVersion: "extraction-source-v2", schemaVersion: "ocr-v2", status: "completed", processorType: "image", processingStrategy: "ocr", pageCount: 1, overallConfidence: 0.96, qualityScore: 0.95, plainText: "RECEIPT Water Bottle Total 40.00" });
  await DocumentProcessingPage.create({ resultId: processingResult._id, documentId: extractionDocument._id, pageNumber: 1, width: 500, height: 800, strategy: "ocr", text: "RECEIPT Water Bottle Total 40.00", confidence: 0.96, qualityScore: 0.95, blocks: [{ text: "Total 40.00", confidence: 0.96, confidenceSource: "paddleocr", boundingBox: { x: 20, y: 50, width: 140, height: 30 } }] });
  extractionDocument.currentProcessingResult = processingResult._id; await extractionDocument.save();
  const accessId = `financial_${extractionDocument._id}`;
  const unauthorized = await fetch(`${baseUrl}/api/documents/${accessId}/extract`, { method: "POST", headers: { ...authHeaders(stranger), "Content-Type": "application/json" }, body: "{}" });
  assert.equal(unauthorized.status, 403);
  const request = () => fetch(`${baseUrl}/api/documents/${accessId}/extract`, { method: "POST", headers: { ...authHeaders(owner), "Content-Type": "application/json" }, body: "{}" });
  const first = await request(); const second = await request();
  assert.equal(first.status, 202); assert.equal(second.status, 202);
  const firstBody = await first.json(); const secondBody = await second.json();
  assert.equal(firstBody.jobId, secondBody.jobId); assert.equal(await DocumentExtractionJob.countDocuments({ documentId: extractionDocument._id, status: "queued" }), 1);
  const [claimedA, claimedB] = await Promise.all([claimNextExtractionJob(), claimNextExtractionJob()]);
  assert.equal([claimedA, claimedB].filter(Boolean).length, 1);
  const extractor = async () => ({ extraction: { schemaType: "generic_receipt", schemaVersion: "1.0", commonFields: { totalAmount: { value: "40", rawValue: "40.00", normalizedValue: "40", dataType: "decimal", confidence: 0.96, confidenceSource: "ai_and_evidence", status: "extracted", evidenceReferences: [{ pageNumber: 1, text: "Total 40.00", boundingBox: { x: 20, y: 50, width: 140, height: 30 } }], warnings: [] } }, lineItems: [], specializedFields: {}, customFields: [], parties: [], dates: [], amounts: [], references: [], validationIssues: [] }, extractionMethod: "text_only", requiresReview: false, confidenceSummary: { overall: 0.95, components: { modelAndEvidence: 0.96, ocr: 0.96, evidence: 1, validation: 1 } }, provider: { modelId: "test/model", promptVersion: "test-v1", usage: { prompt_tokens: 10, completion_tokens: 5 }, rawText: "sensitive raw response", rawDigest: "digest" } });
  await executeExtractionJob(claimedA || claimedB, extractor);
  const successful = await DocumentExtractionResult.findOne({ documentId: extractionDocument._id });
  assert.ok(successful); assert.equal(successful.commonFields.totalAmount.evidenceReferences[0].pageNumber, 1);
  let refreshed = await FinancialDocument.findById(extractionDocument._id); assert.equal(String(refreshed.latestExtractionResult), String(successful._id)); assert.equal(refreshed.extractionStatus, "completed");
  const stateResponse = await fetch(`${baseUrl}/api/documents/${accessId}/extraction`, { headers: authHeaders(owner) }); const stateText = await stateResponse.text();
  assert.equal(stateResponse.status, 200); assert.doesNotMatch(stateText, /sensitive raw response|storageKey|filePath/);
  const forceResponse = await fetch(`${baseUrl}/api/documents/${accessId}/extract`, { method: "POST", headers: { ...authHeaders(owner), "Content-Type": "application/json" }, body: JSON.stringify({ force: true }) });
  assert.equal(forceResponse.status, 202); const forceBody = await forceResponse.json(); assert.notEqual(forceBody.jobId, firstBody.jobId);
  const forcedJob = await claimNextExtractionJob();
  await executeExtractionJob(forcedJob, async () => { throw new DocumentExtractionError({ code: EXTRACTION_ERROR_CODES.AI_PROVIDER_UNAVAILABLE, statusCode: 503, message: "The AI provider is unavailable." }); });
  const failed = await DocumentExtractionJob.findById(forcedJob._id); assert.equal(failed.status, "failed");
  refreshed = await FinancialDocument.findById(extractionDocument._id); assert.equal(String(refreshed.latestExtractionResult), String(successful._id)); assert.equal(refreshed.extractionStatus, "failed");
  const retried = await retryExtractionJob(failed); const retryClaim = await claimNextExtractionJob(); assert.equal(String(retryClaim._id), String(retried._id)); await executeExtractionJob(retryClaim, extractor);
  assert.equal((await DocumentExtractionJob.findById(retried._id)).status, "completed");
});

test("document deletion also removes extraction jobs, classifications, and results", async () => {
  const target = await FinancialDocument.findOne({ fileName: "water-receipt.png" });
  assert.ok(await DocumentClassification.exists({ documentId: target._id })); assert.ok(await DocumentExtractionResult.exists({ documentId: target._id }));
  const response = await fetch(`${baseUrl}/api/financial-audits/${audit.auditId}/documents/${target._id}`, { method: "DELETE", headers: authHeaders(owner) });
  assert.equal(response.status, 200);
  assert.equal(await DocumentExtractionJob.countDocuments({ documentId: target._id }), 0); assert.equal(await DocumentExtractionResult.countDocuments({ documentId: target._id }), 0); assert.equal(await DocumentClassification.countDocuments({ documentId: target._id }), 0);
});

test("task-aware structured client uses strict schema, task model routing, and bounded sanitized output", async () => {
  const encrypted = encryptSecret("sk-or-v1-test-only-not-real");
  const provider = await AIProvider.create({ providerName: "OpenRouter extraction test", providerKind: "openrouter", providerType: "LLM", baseUrl: "https://openrouter.ai/api/v1", modelName: "default/model", purpose: "Extraction", taskTypes: ["document_extraction"], taskModels: { document_extraction: "task/model" }, isActive: true, encryptedApiKey: encrypted.encryptedValue, apiKeyIv: encrypted.iv, apiKeyAuthTag: encrypted.authTag, apiKeyMask: encrypted.mask });
  let captured;
  const response = await callStructuredTask({ task: "document_extraction", category: "Financial", systemPrompt: "Extract only facts.", userPrompt: "synthetic receipt", schemaName: "test_schema", jsonSchema: { type: "object", additionalProperties: false, required: ["value"], properties: { value: { type: "string" } } }, fetchImpl: async (url, options) => { captured = { url, options, body: JSON.parse(options.body) }; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ value: "40" }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200, headers: { "Content-Type": "application/json" } }); } });
  assert.equal(response.structured.value, "40"); assert.equal(captured.body.model, "task/model"); assert.equal(captured.body.response_format.type, "json_schema"); assert.equal(captured.body.response_format.json_schema.strict, true); assert.match(captured.url, /openrouter\.ai/); assert.doesNotMatch(JSON.stringify(response), /sk-or-v1/);
  await AIProvider.deleteOne({ _id: provider._id });
});
