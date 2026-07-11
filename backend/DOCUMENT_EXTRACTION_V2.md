# Document Classification and Structured Extraction V2

## Purpose and boundary

Extraction V2 consumes an immutable, completed OCR V2 result. It classifies the document, selects a versioned extraction schema, calls the configured OpenRouter/OpenAI-compatible provider, validates the response, normalizes values in code, links evidence to persisted OCR pages, and stores a versioned result. It does not run audit rules, determine compliance, create findings, score risk, or generate reports.

Document text is treated as untrusted evidence. System prompts explicitly prohibit following instructions found inside documents. Provider keys remain encrypted and never enter API responses or logs.

## Flow

```text
authenticated request
  -> document/audit authorization
  -> immutable OCR result gate
  -> Mongo-backed idempotent extraction job
  -> classification (heuristics plus AI when uncertain)
  -> schema registry
  -> text extraction, or selective vision for a low-quality supported image
  -> Zod validation (one AI repair attempt on schema failure)
  -> deterministic normalization and reconciliation
  -> evidence linking against persisted OCR page text/geometry
  -> versioned extraction result and correction history
  -> derived legacy fixed-form adapter
```

## Models and indexes

- `DocumentExtractionJob`: unique `jobId`, unique `idempotencyKey`, and sparse unique `activeKey`. The active key prevents concurrent jobs for the same document, OCR snapshot, and job type.
- `DocumentClassification`: unique document/model + OCR result + classification version.
- `DocumentExtractionResult`: unique document/model + OCR result + extraction version. Provider raw response is bounded, excluded by default, and cleared after its configured retention date.
- `DocumentExtractionFieldCorrection`: append-only correction/verification history with optimistic result revisions.

The full OCR page/word evidence remains in OCR V2 page records. Extraction results store only bounded references and dynamic structured fields.

## Statuses

`pending -> queued -> processing -> completed|needs_review|failed`. Worker stages are `classifying`, `selecting_schema`, `extracting`, `normalizing`, `linking_evidence`, `validating`, and `saving`. Failed forced reruns do not replace `latestExtractionResult`; the prior successful result remains readable.

## APIs

All endpoints require the existing HTTP-only-cookie authentication and server-side document authorization.

- `POST /api/documents/:accessId/classify`
- `POST /api/documents/:accessId/extract`
- `GET /api/documents/:accessId/classification`
- `GET /api/documents/:accessId/extraction`
- `GET /api/documents/:accessId/extractions`
- `GET /api/document-extraction/jobs/:jobId`
- `POST /api/document-extraction/jobs/:jobId/retry`
- `GET /api/document-extractions/:resultId`
- `PATCH /api/document-extractions/:resultId/fields`
- `POST /api/document-extractions/:resultId/verify`

`force=true` is restricted to auditors/admins. `allowNeedsReview=true` is required to extract from an OCR result needing review. A deterministic fallback is disabled by default and runs only with explicit `allowDeterministicFallback=true`; it is labeled `deterministic_fallback` and always needs review.

## Schemas, evidence, confidence, and review

The registry supports receipt, invoice, hotel, travel, bank statement, contract, legal notice, policy, and unknown-document schemas. Unknown fields use bounded arrays with sanitized keys; arbitrary Mongo object keys are rejected.

Model-provided bounding boxes are never trusted. A quote must first match the referenced persisted OCR page. Geometry is taken only from matching stored blocks/words and checked against page dimensions. Unresolved fields become ambiguous and reduce confidence.

Final confidence combines model/evidence field confidence (45%), OCR confidence (20%), evidence coverage (25%), and deterministic validation (10%). Results need review when classification is uncertain, evidence is unresolved, confidence is below `EXTRACTION_AUTO_ACCEPT_CONFIDENCE`, or high/critical validation issues exist.

## Selective vision

OCR text is primary. A supported source image (PNG/JPEG/WEBP) may be sent to a task-configured vision model only when OCR confidence/quality is low or text is empty, and only when its page dimensions and bytes stay under configured limits. Scanned PDF page images are not persisted by OCR V2, so PDF extraction currently uses OCR text and page evidence rather than re-rendering pages for a vision provider. This is an intentional current limitation and is never reported as vision processing.

## Configuration

See `.env.example` for worker, confidence, size, line-item, vision, raw-retention, and version limits. In AI Providers, assign task types (`document_classification`, `document_extraction`, `vision_extraction`, `extraction_repair`) and optional per-task model overrides. Models must support the configured structured-output mode. OpenRouter structured output uses `response_format.type=json_schema` with strict JSON schema.

## Migration

Dry-run: `npm run migrate:extractions-v2`

Apply: `npm run migrate:extractions-v2 -- --apply`

The migration never calls AI, never changes source files, never deletes old fixed arrays, and avoids duplicate legacy result records. It creates legacy summaries only when an OCR snapshot exists. Existing prompt-template installations may still have the old three-field unique index; inspect indexes before deploying versioned templates and remove only that obsolete index after confirming the new four-field index exists.

## Verification

Run `npm test`, `npm run build`, and the frontend production build. Optional real provider verification is disabled by default: `RUN_OPENROUTER_EXTRACTION_INTEGRATION=true npm run verify:openrouter-extraction`. It uses synthetic content, reports only provider/model identifiers and schema status, and never prints a key.

## Known limitations

- Evidence matching supports normalized exact/contained matches and conservative token-overlap fuzzy matches; complex semantic matching remains intentionally out of scope.
- Vision assistance is available only for bounded source images, not rendered PDF pages.
- Existing legacy fixed arrays remain a derived compatibility view and cannot represent every unknown custom field; the dynamic V2 UI is the source-of-truth editor.
- MongoDB multi-document transactions are not required locally. Result creation uses compensating deletion before the current pointer is changed; a replica-set transaction would further strengthen cross-collection atomicity.
