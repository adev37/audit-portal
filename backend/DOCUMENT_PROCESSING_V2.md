# Document Processing V2 foundation

## Security and storage

Source documents are not served by Express static middleware. New files are accepted into memory only long enough to validate their extension, declared MIME type, signature, size, and SHA-256 digest. They are then saved under a generated key such as `financial-audits/FIN-000001/<uuid>.pdf`.

`UPLOAD_DIR` is the private local-storage root. A storage key is always relative to this root and is resolved by `LocalStorageAdapter`; absolute paths, backslashes, empty path segments, and `.`/`..` segments are rejected. The adapter interface is intentionally small so an S3-compatible implementation can later provide the same methods.

New records store the display name separately from the generated stored name. API serializers remove `filePath`, `path`, `storageKey`, `storedFileName`, `filename`, and SHA-256 from responses.

## Protected source-document routes

- `GET /api/documents/:accessId/content` returns an inline response for PDF, PNG, JPEG, WEBP, and CSV. Other valid formats are returned as attachments because the browser cannot safely preview them.
- `GET /api/documents/:accessId/download` always returns an attachment.

Both routes require the existing cookie or bearer-token authentication. Access IDs are namespaced (`financial_<ObjectId>`, `legal_<ObjectId>`, or `general_<ObjectId>`), so the resolver queries one known model rather than probing all document collections. Financial and legal access requires the audit creator or an administrator. Generic documents require their uploader or an administrator.

The current audit and user models do not contain `companyId`, tenant membership, or company-role assignments. Creator ownership plus administrator override is therefore the strongest enforceable document-byte boundary. The rule is centralized in `documentAuthorization.service.js` for later tenant scoping.

## Duplicate behavior

Exact SHA-256 duplicates are checked only within the same financial/legal audit (or the same uploader for the legacy generic route). The default response is HTTP 409 with `isDuplicate`, `duplicateOfDocumentId`, and a safe message. A caller must explicitly use `allowDuplicate=true` in the query string or multipart body to store a duplicate; the new record then has `isDuplicate=true` and `duplicateOf` set.

## OCR V2 processing architecture

Upload sets `scanStatus=not_configured`, `processingStatus=uploaded`, and `ocrStatus=Pending`. It does not run OCR or mark OCR complete. A protected process request creates a Mongo-backed `DocumentProcessingJob` and returns immediately. The in-process worker claims jobs atomically, reads bytes through the private storage abstraction, routes the detected format, persists a summary `DocumentProcessingResult`, and writes each physical/logical page to a separate `DocumentProcessingPage` record.

PDF and image bytes are sent only to the protected loopback OCR service. That service performs page-level native text validation, rendering, preprocessing, PaddleOCR, confidence, quality analysis, and pixel-coordinate layout. DOCX, XLSX, and CSV remain inside Node and use Mammoth, ExcelJS, and csv-parse respectively; their evidence references are logical and never invent page coordinates.

The V2 result is authoritative. `ocrText`, `ocrConfidence`, `ocrStatus`, `pageCount`, and the bounded parent `pages` array are compatibility summaries. Detailed text, blocks, and words live in page records rather than audit records.

```text
private storage -> queued job -> atomic worker claim -> format router
  -> PDF/image OCR service OR native office parser
  -> result summary + separate page records -> compatibility summary
```

## Processing API

- `POST /api/documents/:accessId/process`
- `GET /api/documents/:accessId/processing`
- `GET /api/documents/:accessId/processing/results?page=1&limit=20`
- `GET /api/documents/:accessId/processing/pages?page=1&limit=25&resultId=...`
- `GET /api/document-processing/jobs/:jobId`
- `POST /api/document-processing/jobs/:jobId/retry`

All routes resolve the job/result back to a namespaced authorized document. Result list limits are capped at 50 and page list limits at 100. Storage keys, physical paths, the OCR service URL, and its token are not serialized.

Compatibility financial/legal OCR routes enqueue the same V2 jobs. The older synchronous controller functions are intentionally not routed. OCR V2 never runs deterministic field extraction or merges audit rows; AI extraction remains a separate endpoint and is rejected while OCR is queued, processing, failed, or needs review without `allowNeedsReview=true`.

## Statuses, idempotency, and worker lifecycle

Status mappings are `uploaded/Pending`, `queued/Queued`, `processing/Processing`, `completed/Completed`, `needs_review/Needs Review`, and `failed/Failed`. Review policy uses `OCR_AUTO_ACCEPT_CONFIDENCE`, `OCR_REVIEW_CONFIDENCE`, and `OCR_MIN_QUALITY_SCORE` plus page failures and critical quality warnings.

A unique sparse document-wide `activeKey` allows only one active OCR job, including force requests. Enqueue waits for the Mongo index to be initialized before accepting the first request. Repeated clicks return the active job; completed results are reused without force; force creates a unique run version. Claims use atomic `findOneAndUpdate`, lock heartbeats prevent normal long OCR from appearing stale, and startup recovers expired locks. Exhausted stale jobs update both current and legacy document statuses to failed. The worker starts only after MongoDB connects, is disabled automatically under `NODE_ENV=test`, and stops polling and waits for its active operation during graceful shutdown.

Configure:

```env
DOCUMENT_PROCESSING_WORKER_ENABLED=true
DOCUMENT_PROCESSING_WORKER_ID=
DOCUMENT_PROCESSING_POLL_INTERVAL_MS=1000
DOCUMENT_PROCESSING_LOCK_TIMEOUT_MS=300000
DOCUMENT_PROCESSING_MAX_ATTEMPTS=3
OCR_SERVICE_ENABLED=true
OCR_SERVICE_URL=http://127.0.0.1:8100
OCR_SERVICE_TOKEN=use-a-random-32-character-or-longer-internal-token
OCR_REQUEST_TIMEOUT_MS=120000
```

Leave the worker ID blank to generate a unique runtime ID. On CPU-only Windows, complex multi-page scans may exceed the example 120-second request timeout; measure representative documents and raise the timeout deliberately if required. A backend timeout cannot cancel native inference already running in the Python worker.

## Persistence limits and failure behavior

OCR responses are schema validated and capped at 10 MB by the client. A page allows at most 200,000 text characters, 5,000 blocks, 20,000 words and 100 quality issues; page count is bounded by `OCR_MAX_PAGES`. Normalized result text is capped at 2,000,000 characters. Page evidence is stored separately with a unique `(resultId, pageNumber)` index, avoiding unbounded growth in document/audit records.

Persistence uses compensating cleanup because standalone/local MongoDB does not support multi-document transactions. If page/result insertion fails, newly inserted pages and the new summary are deleted. A failed force run does not replace `latestProcessingResult`, so the last successful version remains accessible while current `processingStatus` and `ocrStatus` both report failure. Document and audit deletion remove associated jobs, results, and pages.

## Legacy OCR migration

Existing OCR fields are not discarded and historical files are not reprocessed. Run `npm run migrate:ocr-v2` for a dry run, then `npm run migrate:ocr-v2 -- --apply` after backup and review. The script creates idempotent `processingVersion=legacy` summary/page records where practical, never calls OCR, never modifies source files, and reports counts without document content or paths.

## Existing records and migration

Runtime fallback accepts an old `filePath`/`path` only when its resolved location remains inside the configured `UPLOAD_DIR`. Unsafe or missing legacy paths are rejected and never passed to read or delete calls.

Migration is non-destructive: it copies each readable legacy file to a generated storage key, updates metadata, and removes only the legacy path field from MongoDB. The original physical file remains in place.

1. Back up MongoDB and the upload directory.
2. Keep `UPLOAD_DIR` pointed at the existing upload root for the migration. The static route is already removed, so that directory is no longer publicly served.
3. Run a dry run: `npm run migrate:documents-v2`.
4. Review the discovered/migrated/skipped counts and server-side safe codes.
5. Apply: `npm run migrate:documents-v2 -- --apply`.
6. Verify protected preview/download for representative financial, legal, and generic records.
7. Do not delete the original legacy files until a separate, reviewed retention operation is approved.

For a fresh deployment, use `UPLOAD_DIR=./private-uploads`. If an existing deployment later changes its storage root, copy the migrated namespaced directories to the new root before changing `UPLOAD_DIR`; storage keys remain relative.
