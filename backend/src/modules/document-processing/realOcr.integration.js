import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";

const token = process.env.REAL_OCR_SERVICE_TOKEN;
const imagePath = process.env.REAL_OCR_IMAGE_PATH;
const scannedPdfPath = process.env.REAL_OCR_PDF_PATH;
if (!token || !imagePath || !scannedPdfPath) throw new Error("REAL_OCR_SERVICE_TOKEN, REAL_OCR_IMAGE_PATH, and REAL_OCR_PDF_PATH are required");

const uploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), "audit-real-ocr-"));
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "j".repeat(40);
process.env.AI_PROVIDER_ENCRYPTION_KEY = "e".repeat(40);
process.env.UPLOAD_DIR = uploadRoot;
process.env.OCR_SERVICE_ENABLED = "true";
process.env.OCR_SERVICE_URL = "http://127.0.0.1:8100";
process.env.OCR_SERVICE_TOKEN = token;
process.env.OCR_REQUEST_TIMEOUT_MS = "300000";
process.env.OCR_MAX_RETRIES = "0";
process.env.DOCUMENT_PROCESSING_WORKER_ENABLED = "false";
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = "true";

const [{ MongoMemoryServer }, mongooseModule, jwtModule] = await Promise.all([
  import("mongodb-memory-server"),
  import("mongoose"),
  import("jsonwebtoken")
]);
const mongoose = mongooseModule.default;
const jwt = jwtModule.default;
const { app } = await import("../../app.js");
const { env } = await import("../../config/env.js");
const { FinancialAudit } = await import("../../models/FinancialAudit.js");
const { FinancialDocument } = await import("../../models/FinancialDocument.js");
const { DocumentProcessingJob } = await import("../../models/DocumentProcessingJob.js");
const { DocumentProcessingPage } = await import("../../models/DocumentProcessingPage.js");
const { DocumentProcessingResult } = await import("../../models/DocumentProcessingResult.js");
const { User, ROLES } = await import("../../models/User.js");
const { runProcessingWorkerOnce } = await import("./documentProcessingWorker.service.js");
const { processDocumentV2 } = await import("./documentProcessingV2.service.js");
const { ingestAuditDocuments } = await import("../../services/documentIngestion.service.js");

let mongo;
let server;
const started = Date.now();
const summary = {};

const call = async (baseUrl, route, { method = "GET", cookie, body } = {}) => {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json();
  return { response, payload };
};

try {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const owner = await User.create({ name: "Real OCR Auditor", email: "real-ocr@example.test", password: "password123", role: ROLES.AUDITOR });
  const audit = await FinancialAudit.create({
    auditId: "FIN-REAL-OCR-001",
    companyName: "Synthetic Verification Company",
    branch: "Test",
    employeeName: "Single Employee Fixture",
    department: "Finance",
    claimMonth: "2026-07",
    auditType: "Expense",
    createdBy: owner._id
  });
  const image = await fs.readFile(imagePath);
  const [document] = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files: [{ originalname: "synthetic-expense.png", mimetype: "image/png", buffer: image }],
    user: owner,
    documentType: "Employee Expense"
  });
  const accessId = `financial_${document._id}`;
  const cookie = `accessToken=${jwt.sign({ id: String(owner._id) }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const beforeAudit = JSON.stringify((await FinancialAudit.findById(audit._id).lean()).extractedData);
  const [first, second] = await Promise.all([
    call(baseUrl, `/api/documents/${accessId}/process`, { method: "POST", cookie, body: {} }),
    call(baseUrl, `/api/documents/${accessId}/process`, { method: "POST", cookie, body: {} })
  ]);
  assert.equal(first.response.status, 202);
  assert.equal(second.response.status, 202);
  assert.equal(first.payload.jobId, second.payload.jobId);
  assert.equal(await DocumentProcessingJob.countDocuments({ documentId: document._id, status: { $in: ["queued", "processing"] } }), 1);

  assert.equal(await runProcessingWorkerOnce(), true);
  const completed = await call(baseUrl, `/api/documents/${accessId}/processing`, { cookie });
  assert.equal(completed.response.status, 200);
  assert.ok(["completed", "needs_review"].includes(completed.payload.result.status));
  assert.equal(completed.payload.pages.length, 1);
  const firstResultId = String(completed.payload.result._id);
  const firstPage = await DocumentProcessingPage.findOne({ resultId: firstResultId }).lean();
  assert.ok(firstPage?.text);
  assert.ok(firstPage.blocks.length > 0);
  assert.equal(JSON.stringify((await FinancialAudit.findById(audit._id).lean()).extractedData), beforeAudit, "OCR must not merge structured audit rows");
  const completedReuse = await call(baseUrl, `/api/documents/${accessId}/process`, { method: "POST", cookie, body: {} });
  assert.equal(completedReuse.response.status, 200);
  assert.equal(completedReuse.payload.jobId, first.payload.jobId);
  assert.equal(await DocumentProcessingResult.countDocuments({ documentId: document._id }), 1);

  const originalUrl = env.ocrService.url;
  env.ocrService.url = "http://127.0.0.1:65534";
  env.ocrService.timeoutMs = 1000;
  const [forceOne, forceTwo] = await Promise.all([
    call(baseUrl, `/api/documents/${accessId}/process`, { method: "POST", cookie, body: { force: true } }),
    call(baseUrl, `/api/documents/${accessId}/process`, { method: "POST", cookie, body: { force: true } })
  ]);
  assert.equal(forceOne.payload.jobId, forceTwo.payload.jobId);
  assert.equal(await DocumentProcessingJob.countDocuments({ documentId: document._id, status: { $in: ["queued", "processing"] } }), 1);
  assert.equal(await runProcessingWorkerOnce(), true);
  const failedDocument = await FinancialDocument.findById(document._id).lean();
  assert.equal(failedDocument.processingStatus, "failed");
  assert.equal(failedDocument.ocrStatus, "Failed");
  assert.equal(String(failedDocument.latestProcessingResult), firstResultId);
  assert.ok(await DocumentProcessingResult.exists({ _id: firstResultId, status: { $in: ["completed", "needs_review"] } }));

  const activeGate = async (processingStatus, ocrStatus, allowNeedsReview) => {
    await FinancialDocument.updateOne({ _id: document._id }, { $set: { processingStatus, ocrStatus, ocrText: "existing successful OCR summary" } });
    return call(baseUrl, `/api/financial-audits/${audit.auditId}/documents/${document._id}/extract`, {
      method: "POST", cookie, body: allowNeedsReview === undefined ? {} : { allowNeedsReview }
    });
  };
  assert.equal((await activeGate("queued", "Queued")).response.status, 409);
  assert.equal((await activeGate("processing", "Processing")).response.status, 409);
  assert.equal((await activeGate("failed", "Failed")).response.status, 409);
  assert.equal((await activeGate("needs_review", "Needs Review")).response.status, 409);
  const allowedReview = await activeGate("needs_review", "Needs Review", true);
  assert.notEqual(allowedReview.response.status, 409);
  const allowedCompleted = await activeGate("completed", "Completed");
  assert.notEqual(allowedCompleted.response.status, 409);

  await FinancialDocument.updateOne({ _id: document._id }, { $set: { processingStatus: "failed", ocrStatus: "Failed", latestProcessingResult: firstResultId } });
  env.ocrService.url = originalUrl;
  env.ocrService.timeoutMs = 300000;
  const retry = await call(baseUrl, `/api/document-processing/jobs/${forceOne.payload.jobId}/retry`, { method: "POST", cookie, body: {} });
  assert.equal(retry.response.status, 202);
  assert.equal(await runProcessingWorkerOnce(), true);
  const recovered = await call(baseUrl, `/api/documents/${accessId}/processing`, { cookie });
  assert.ok(["completed", "needs_review"].includes(recovered.payload.result.status));
  assert.notEqual(String(recovered.payload.result._id), firstResultId);
  assert.ok(await DocumentProcessingResult.exists({ _id: firstResultId }));

  const [csvDocument] = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files: [{ originalname: "synthetic-expense.csv", mimetype: "text/csv", buffer: Buffer.from("category,amount\nTaxi,125\n") }],
    user: owner,
    documentType: "Expense CSV"
  });
  let ocrCalled = false;
  const office = await processDocumentV2({
    document: csvDocument,
    updateStage: async () => {},
    client: { process: async () => { ocrCalled = true; throw new Error("Office document reached OCR"); } }
  });
  assert.equal(ocrCalled, false);
  assert.equal(office.processorType, "csv");

  const [scannedDocument] = await ingestAuditDocuments({
    kind: "financial",
    audit,
    files: [{ originalname: "synthetic-scanned-expense.pdf", mimetype: "application/pdf", buffer: await fs.readFile(scannedPdfPath) }],
    user: owner,
    documentType: "Scanned Employee Expense"
  });
  const scannedAccessId = `financial_${scannedDocument._id}`;
  const scannedQueued = await call(baseUrl, `/api/documents/${scannedAccessId}/process`, { method: "POST", cookie, body: {} });
  assert.equal(scannedQueued.response.status, 202);
  assert.equal(await runProcessingWorkerOnce(), true);
  const scannedCompleted = await call(baseUrl, `/api/documents/${scannedAccessId}/processing`, { cookie });
  assert.ok(["completed", "needs_review"].includes(scannedCompleted.payload.result.status));
  assert.equal(scannedCompleted.payload.result.processingStrategy, "ocr");
  assert.equal(scannedCompleted.payload.pages.length, 1);

  summary.realFlow = {
    duplicateClicksJobIdStable: true,
    completedDidNotRerunWithoutForce: true,
    initialStatus: completed.payload.result.status,
    pageRecords: await DocumentProcessingPage.countDocuments({ documentId: document._id }),
    failurePreservedPreviousResult: true,
    retryStatus: recovered.payload.result.status,
    forceRequestsShareActiveJob: true,
    aiGatingVerified: true,
    ocrDidNotMergeRows: true,
    officeBypassedOcr: !ocrCalled,
    scannedPdfStatus: scannedCompleted.payload.result.status,
    durationSeconds: Math.round((Date.now() - started) / 1000)
  };
  console.log(JSON.stringify(summary));
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
  await fs.rm(uploadRoot, { recursive: true, force: true });
}
