# CODEBASE_AUDIT_REPORT

Repository audited: `C:\Users\Rajde\OneDrive\Desktop\audit-portal`  
Audit date: 2026-07-10  
Scope: backend, frontend, models, routes, controllers, middleware, services, OCR, AI provider integration, financial/legal workflows, reports, rules, storage, auth, config, generated artifacts, tests, deployment readiness.

Original audit verification notes:

- No source code was modified during the original audit pass. Later remediation work has now been completed and is summarized in `## 20. Changes Implemented Since Audit`.
- Reviewed 112 source/config files and about 18,085 source/config lines, excluding `node_modules`, `dist`, `uploads`, logs, and package-lock files from the line total.
- Also inspected generated `frontend/dist`, committed upload files, logs, package manifests, `.env` files, and README for deployment/security context.
- Backend syntax check passed through `npm run build` in `backend`.
- Frontend build could not run during the original audit because `vite` was not available in the local frontend install. After remediation, frontend dependencies were available and `npm run build` passed.
- There were no test files (`*.test.*` / `*.spec.*`) in the original repository state. Backend tests have since been added for environment validation, encryption, and OpenRouter provider behavior.
- The workspace is not a Git repository, so committed/uncommitted state could not be verified with Git.

Current remediation status as of 2026-07-10:

- P0 environment/secrets remediation has been partially completed.
- `JWT_SECRET` and `AI_PROVIDER_ENCRYPTION_KEY` are now validated as separate secrets, and local values were regenerated without printing them.
- `AI_PROVIDER_ENCRYPTION_KEY` no longer falls back to `JWT_SECRET` and rejects provider API key formats.
- Real `.env` files are ignored and safe `.env.example` files are present.
- Normal backend startup no longer silently seeds users or AI provider keys.
- OpenRouter is now a first-class AI provider kind with encrypted-key storage, optional env fallback, sanitized testing, and configurable model IDs.
- Backend tests now exist and pass.
- Remaining P0 manual work: rotate the exposed MongoDB credential and exposed OpenRouter key in their external dashboards, then re-enter provider keys through the AI Providers UI/API.

## 1. Application Overview

The application is a MERN audit portal for creating financial and legal audits, uploading supporting documents, extracting text from documents, manually reviewing extracted fields, running rule checks, and exporting PDF/Excel reports. It also has admin screens for users, rules/policies, AI providers, prompt templates, dashboard statistics, and agent workflow visibility.

Main business workflows:

1. User logs in with JWT cookie auth.
2. User creates a financial or legal audit.
3. User uploads documents against the audit.
4. User runs OCR per document or in a batch.
5. User optionally runs AI extraction after OCR.
6. User corrects extracted rows in a fixed review workspace.
7. User saves manual review.
8. User runs financial/legal rule checks.
9. User views findings and exports PDF/Excel reports.
10. Objection reports are derived dynamically from generated findings.

Main frontend modules:

- `frontend/src/App.jsx`: route map.
- `frontend/src/context/AuthContext.jsx`: session restore, login, logout.
- `frontend/src/pages/NewAuditPage.jsx`: financial/legal audit creation and upload wizard.
- `frontend/src/pages/FinancialAuditDetailsPage.jsx`: large financial workflow page.
- `frontend/src/pages/LegalAuditDetailsPage.jsx`: large legal workflow page.
- `frontend/src/pages/AuditListPage.jsx`: financial/legal report lists and export buttons.
- `frontend/src/pages/RulesDocumentsPage.jsx`: visual policy/rule builder.
- `frontend/src/pages/AIProvidersPage.jsx`: provider and prompt-template admin.
- `frontend/src/pages/AgentWorkflowPage.jsx`: workflow stage visibility.
- `frontend/src/pages/*Objection*`: objection report lists/details.
- `frontend/src/store/api/auditApi.js`: RTK Query API wrapper, partially duplicated by direct Axios usage.

Main backend modules:

- `backend/src/app.js`: Express app, middleware, static uploads, route registration.
- `backend/src/controllers/financialAudit.controller.js`: financial CRUD, uploads, OCR, extraction, rules, exports.
- `backend/src/controllers/legalAudit.controller.js`: legal CRUD, uploads, OCR, extraction, rules, exports.
- `backend/src/controllers/audit.controller.js`: dashboard, legacy reports, objection report aggregation/export.
- `backend/src/services/ocr.service.js`: selectable PDF text extraction and adapter-required failures.
- `backend/src/services/aiProviderExtraction.service.js`: configured LLM extraction with deterministic fallback.
- `backend/src/services/financialRuleEngine.service.js`: financial rule checks.
- `backend/src/services/legalRuleEngine.service.js`: legal rule checks.
- `backend/src/services/financialReport.service.js` and `legalReport.service.js`: PDF/Excel report generation.
- `backend/src/models/*`: Mongoose models for users, audits, documents, findings, policies, jobs, providers, reports.

Technology stack:

- Frontend: React 18, Vite, React Router, Tailwind CSS, lucide-react, Axios, Redux Toolkit Query.
- Backend: Node.js ESM, Express, Mongoose, MongoDB, JWT, cookie-parser, helmet, cors, morgan, multer, pdf-parse, pdfkit, exceljs.
- Auth: JWT signed with `JWT_SECRET`, stored in an httpOnly cookie named `accessToken`; backend also accepts Bearer tokens.
- Storage: local filesystem under `backend/uploads/documents`.
- Reports: PDFKit and ExcelJS streamed from live MongoDB data.
- OCR: selectable PDF text extraction only; images/scanned PDFs intentionally fail with adapter-required errors.
- AI extraction: configured provider call for text-only OCR content, with deterministic fallback parser.

Current database structure:

- `User`: name/email/password/role/status.
- `FinancialAudit`, `LegalAudit`: audit metadata, status, final status, risk score, extractedData mixed object, createdBy.
- `FinancialDocument`, `LegalDocument`: uploaded file metadata, OCR fields, extraction fields, raw AI response, extractedData.
- `FinancialFinding`, `LegalFinding`: generated rule findings, policy snapshots, source metadata.
- `Policy`: database-stored policy/rule metadata as mixed `conditions` and `limits`.
- `AIProvider`: provider settings and encrypted API key fields.
- `PromptTemplate`: extraction/report prompt text.
- `AiJob`: workflow stage/job logs.
- Legacy/generic models: `AuditReport`, `ObjectionableItem`, `Document`, `Counter`.

Current authentication flow:

- `POST /api/auth/login` validates email/password, rejects inactive users, signs a JWT, and sets `accessToken` cookie (`backend/src/controllers/auth.controller.js:21`).
- `protect` reads cookie first, then Bearer token (`backend/src/middleware/auth.middleware.js:12`).
- Frontend restores session through `/auth/me` in `AuthContext` (`frontend/src/context/AuthContext.jsx:12`).
- Frontend login form pre-fills demo credentials (`frontend/src/pages/LoginPage.jsx:10` and `:97`).

Current document-processing flow:

- Multer stores files in `uploads/documents` (`backend/src/middleware/upload.middleware.js:6`).
- Financial/legal upload controllers create document rows and move Draft audit status to Documents Uploaded (`financialAudit.controller.js:348`, `legalAudit.controller.js:271`).
- OCR endpoint calls `extractTextFromFile` (`financialAudit.controller.js:430`, `legalAudit.controller.js:352`).
- Selectable PDFs are parsed by `pdf-parse`; scanned/image/Office/CSV files fail with 422 adapter-required errors (`backend/src/services/ocr.service.js:48`, `:96`, `:114`).
- OCR result is also passed through deterministic extraction and merged into audit `extractedData`.
- AI extraction endpoint requires existing `ocrText`, then calls configured provider or fallback parser (`financialAudit.controller.js:547`, `legalAudit.controller.js:466`).

Current financial audit flow:

- Create audit -> upload documents -> run OCR -> optional AI extraction -> save fixed financial review sections -> run financial rule engine -> export PDF/Excel.
- Rule engine uses active financial `Policy` rows if matched by policy name, otherwise default policy constants (`backend/src/services/financialRuleEngine.service.js:182`).
- Findings are regenerated by deleting all generated findings and recreating them (`financialRuleEngine.service.js:518`).
- Totals and final status are written back to `FinancialAudit` (`financialRuleEngine.service.js:522`).

Current legal audit flow:

- Create audit -> upload legal documents -> run OCR -> optional AI extraction -> save fixed legal review sections -> run legal rule engine -> export PDF/Excel.
- Legal rules check expiry dates, signatures/stamps, clauses, compliance due dates, legal notice status, and hearing dates (`backend/src/services/legalRuleEngine.service.js:166`).
- Findings are regenerated by deleting all generated findings and recreating them (`legalRuleEngine.service.js:399`).

Current report-generation flow:

- Financial/legal report exports are GET endpoints that stream a PDF or Excel workbook from current live audit/documents/findings data (`financialReport.service.js:221`, `legalReport.service.js:319`).
- Exporting a report mutates the audit status to `Report Generated` (`financialAudit.controller.js:688`, `:708`; `legalAudit.controller.js:605`, `:625`).
- Objection reports are not persisted as report snapshots. They are computed dynamically from `Finding` rows in `audit.controller.js`.

## 2. Complete Feature Inventory

| Feature | Frontend location | Backend location | Database model | API endpoint | Current status | Working / Partial / Broken / Missing | Notes |
|---|---|---|---|---|---|---|---|
| Login | `frontend/src/pages/LoginPage.jsx` | `auth.controller.js` | `User` | `POST /api/auth/login` | Implemented | Partial | Cookie auth works, but demo credentials are displayed and no rate limit/lockout exists. |
| Logout/session restore | `AuthContext.jsx`, `ProtectedRoute.jsx` | `auth.controller.js`, `auth.middleware.js` | `User` | `POST /api/auth/logout`, `GET /api/auth/me` | Implemented | Partial | Bearer fallback remains; CSRF not addressed. |
| User management | `UsersPage.jsx` | `user.controller.js` | `User` | `GET/POST /api/users` | Implemented | Partial | Create/list only; no update/reset/deactivate audit trail. |
| Roles and permissions | `Sidebar.jsx`, route checks | `role.middleware.js`, route files | `User.role` | Many | Implemented | Partial | Role checks exist, but no ownership/tenant isolation. |
| Financial audit creation | `NewAuditPage.jsx` | `financialAudit.controller.js` | `FinancialAudit` | `POST /api/financial-audits` | Implemented | Partial | Minimal validation; client sends totals/status fields. |
| Legal audit creation | `NewAuditPage.jsx` | `legalAudit.controller.js` | `LegalAudit` | `POST /api/legal-audits` | Implemented | Partial | Minimal validation; no tenant/company ownership. |
| Audit lists | `AuditListPage.jsx` | financial/legal controllers | Audit models | `GET /api/*-audits` | Implemented | Partial | Pagination/filtering exists; all users can list all records. |
| Upload documents | `NewAuditPage.jsx`, details pages | upload middleware + controllers | `FinancialDocument`, `LegalDocument` | `POST /api/*-audits/:auditId/documents` | Implemented | Partial | Local disk only, MIME trust, no malware scan/hash dedupe before save. |
| Generic document upload | No visible primary UI | `document.controller.js` | `Document` | `POST /api/documents/upload` | Implemented | Partial/dead | Generic document model is not integrated with audit workflow. |
| Document preview | details pages | static uploads | Document models | `/uploads/documents/:file` | Implemented | Partial/security risk | Files are publicly served if filename is known. |
| OCR for selectable PDF | details pages | `ocr.service.js` | Document OCR fields | `POST /api/*-audits/:auditId/documents/:documentId` | Implemented | Partial | Text PDFs only. Multi-page text stored as one page. |
| OCR for images/scanned PDFs | details pages | `ocr.service.js` | Document OCR fields | Same | Implemented as failure | Broken for user expectation | Always 422 adapter-required; no real image OCR. |
| AI extraction | details pages | `aiProviderExtraction.service.js` | Document extraction fields | `POST /api/*/documents/:id/extract` | Implemented | Partial | Text-only LLM extraction; falls back silently to deterministic parser. |
| Manual correction | detail pages | update controllers | Audit `extractedData` | `PUT /api/*-audits/:auditId` | Implemented | Partial | No version history, reviewer identity, or field-level evidence. |
| Fixed financial review schema | `FinancialAuditDetailsPage.jsx` | model/controller/rule service | `FinancialAudit.extractedData` | `PUT /api/financial-audits/:auditId` | Implemented | Partial | Fixed sections: expense/hotel/fuel/toll/invoice only. |
| Fixed legal review schema | `LegalAuditDetailsPage.jsx` | model/controller/rule service | `LegalAudit.extractedData` | `PUT /api/legal-audits/:auditId` | Implemented | Partial | Fixed sections: contract/clause/license/compliance/litigation. |
| Rule builder/policies | `RulesDocumentsPage.jsx` | `policy.controller.js` | `Policy` | `/api/policies` | Implemented | Partial | UI stores generic JSON, but engines only honor specific policy names/limit keys. |
| Financial rule comparison | `FinancialAuditDetailsPage.jsx` | `financialRuleEngine.service.js` | `FinancialFinding` | `POST /api/financial-audits/:auditId/run-rules` | Implemented | Partial | Deterministic but not transactional/idempotent; totals can be wrong. |
| Legal rule comparison | `LegalAuditDetailsPage.jsx` | `legalRuleEngine.service.js` | `LegalFinding` | `POST /api/legal-audits/:auditId/run-rules` | Implemented | Partial | Uses current date for expiry; old reports change over time. |
| Objection calculation | objection pages | rule engines + `audit.controller.js` | Finding models | `/api/audits/objection-*` | Implemented | Partial | Live aggregation, no persisted report snapshot. |
| Recovery calculation | financial pages/reports | financial rule/report services | `FinancialFinding` | Reports endpoints | Implemented | Partial/buggy | Uses absolute differences for underclaimed mismatches too. |
| Risk score | details/dashboard | rule engines | Audit models | rule endpoints | Implemented | Partial | Simple additive scoring; no calibrated risk model/version. |
| PDF export | details/list pages | report services | live audit/docs/findings | `GET /api/*-audits/:auditId/report/pdf` | Implemented | Partial | Export mutates status; no snapshot; table truncates rows. |
| Excel export | details/list pages | report services | live audit/docs/findings | `GET /api/*-audits/:auditId/report/excel` | Implemented | Partial | Better detail than PDF, but live data and no snapshot/hash evidence. |
| Objection PDF/Excel export | objection pages | `audit.controller.js` | Finding models | `GET /api/audits/objection-reports/:auditId/report/:format` | Implemented | Partial | PDF is same parent report, not an objection-only PDF. |
| Dashboard stats | `DashboardPage.jsx` | `dashboardStats.service.js` | Audit/Finding/Document | `GET /api/audits/stats` | Implemented | Partial | 45s in-memory cache; no tenant/role isolation. |
| Agent workflow | `AgentWorkflowPage.jsx` | `aiJob.controller.js` | `AiJob` + audits/docs/findings | `GET /api/ai-jobs/workflows` | Implemented | Partial | UI-only workflow; no queue or retry executor. |
| AI provider config | `AIProvidersPage.jsx` | `aiConfig.controller.js` | `AIProvider`, `PromptTemplate` | `/api/ai-config/*` | Implemented | Partial/security risk | Secrets encrypted with JWT secret fallback; committed seed API key exists. |
| Audit logs | workflow page | `AiJob`, provider usage logs | `AiJob`, `AIProvider.usageLogs` | `/api/ai-jobs/workflows` | Partial | Missing | Not an immutable audit trail for CRUD/security/data changes. |
| Search/filter/pagination | list pages | pagination utils/controllers | N/A | list endpoints | Implemented | Partial | Objection pages double-filter server and client; some filters are page-local only. |
| Delete/archive | financial objection page | financial controller | `FinancialAudit.archivedAt` | `DELETE/PATCH /api/financial-audits/:auditId` | Partial | Broken/inconsistent | Legal has delete but no archive; delete hard-removes records. |
| Notifications | `Topbar.jsx` bell | None | None | None | UI only | Missing | Bell has no backend or state. |
| Background jobs | workflow UI | `AiJob` service | `AiJob` | synchronous endpoints | Simulated/synchronous | Missing | Processing happens in request lifecycle. |
| Validation | scattered client checks | controllers/Mongoose | All | All | Minimal | Partial | No central request schema validation. |
| Tests | None | None | None | N/A | Not present | Missing | No unit/integration/E2E/security tests. |

## 3. File-by-File Architecture Review

Important backend files:

- `backend/src/app.js`: Express setup. Responsibility is clear, but `app.use("/uploads", express.static(...))` at line 37 exposes all uploaded documents without auth. Add authenticated document serving.
- `backend/src/config/env.js`: Environment defaults. `jwtSecret` falls back to a development string at line 9; production should fail if missing.
- `backend/src/config/db.js`: MongoDB connection and in-memory dev fallback. Good for demos, risky if developers accidentally rely on memory DB. Production exits on DB failure.
- `backend/src/controllers/auth.controller.js`: Login/logout/profile. Small and readable. Missing rate limit, lockout, CSRF strategy, refresh/session rotation.
- `backend/src/controllers/financialAudit.controller.js`: Too large. Mixes CRUD, storage, OCR, extraction, totals, status transitions, jobs, and report export. Split into audit CRUD, document service, OCR/extraction orchestration, report controller, and transition service.
- `backend/src/controllers/legalAudit.controller.js`: Same problem as financial controller, with duplicated logic and inconsistent merge behavior.
- `backend/src/controllers/audit.controller.js`: Too broad. Combines legacy generic reports, dashboard, objection list/detail/export aggregation. Split objection reporting into service/controller, and remove or isolate legacy `AuditReport`.
- `backend/src/controllers/aiJob.controller.js`: Large read-model builder. Good idea, but it queries all audits/documents/findings into memory before filtering, which will not scale.
- `backend/src/controllers/aiConfig.controller.js`: Admin provider/template CRUD. Reasonable size, but validation and provider testing should be in services.
- `backend/src/controllers/policy.controller.js`: Simple CRUD. Missing rule versioning and safe delete checks.
- `backend/src/controllers/document.controller.js`: Generic upload/list, disconnected from audit-specific document models. Likely dead or legacy code.
- `backend/src/middleware/upload.middleware.js`: Multer storage/filter. Needs content sniffing, private paths, hash calculation, virus scanning, and tighter MIME handling.
- `backend/src/middleware/error.middleware.js`: Returns stack traces outside production. Fine for dev; should add structured errors and request IDs.
- `backend/src/services/ocr.service.js`: Clear abstraction, but implementation is PDF text extraction only, not OCR. Multi-page text is collapsed into one page row.
- `backend/src/services/aiExtraction.service.js`: Deterministic regex parser. Useful fallback, but "mock" text remains in output and extraction quality is low.
- `backend/src/services/aiProviderExtraction.service.js`: Handles provider calls and fallback. Needs schema versioning, provider/category scoping, better JSON repair, and no silent fallback for production.
- `backend/src/services/financialRuleEngine.service.js`: Critical business logic. Too large, hardcoded rule names, no transaction, some amount math is wrong. Rule engine and calculators should be separated.
- `backend/src/services/legalRuleEngine.service.js`: Similar to financial engine. Uses current date directly, so rule outcomes are not reproducible unless report date is snapshotted.
- `backend/src/services/financialReport.service.js` and `legalReport.service.js`: Report payload, PDF layout decisions, Excel workbook creation, row mapping all mixed. Report generation uses live data and truncates PDF tables.
- `backend/src/services/reportPdfLayout.service.js` and `reportWorkbook.service.js`: Helpful shared layout helpers. Some report-specific assumptions remain in service callers.
- `backend/src/data/seed.js`: Seeds demo users, sample audits/findings, prompts, and provider. It reads AI provider API key from `.env` and stores provider config. Demo data belongs behind explicit seed command, not always at server start.

Important frontend files:

- `frontend/src/App.jsx`: Clear route map, but frontend route protection is only auth-level. Role protection is navigation-only.
- `frontend/src/context/AuthContext.jsx`: Simple session context. Good fit. It uses cookies, but RTK Query also checks localStorage tokens elsewhere.
- `frontend/src/store/api/auditApi.js`: RTK Query wrapper is partially unused because many pages call Axios directly. This duplicates API behavior and invalidation logic.
- `frontend/src/pages/FinancialAuditDetailsPage.jsx`: Very large workflow component. It owns forms, API calls, document URLs, OCR, AI extraction, report downloads, tab rendering, calculations, and tables. Split into hooks and subcomponents.
- `frontend/src/pages/LegalAuditDetailsPage.jsx`: Same structure and duplication as financial page. Extract shared document/workflow components.
- `frontend/src/pages/NewAuditPage.jsx`: Large, includes both financial and legal wizards. Upload loop is sequential and not transactional with audit creation.
- `frontend/src/pages/RulesDocumentsPage.jsx`: Large visual rule builder; UI implies generic operator-driven rules, but backend engines use hardcoded rule mappings.
- `frontend/src/pages/AIProvidersPage.jsx`: Large admin page. It handles forms, JSON parsing, provider actions, template actions, lists, and stats in one component.
- `frontend/src/pages/AuditListPage.jsx`: Duplicates financial/legal table logic and export behavior.
- `frontend/src/pages/ObjectionableDataPage.jsx` and financial objection pages: duplicate list/detail/export flows and partly overlap in routing.
- `frontend/src/data/dummyData.js`: Mostly demo/dead data; `RulesDocumentsPage` still imports it for non-policy document-type cards.

Files above 400 lines:

| File | Lines | Refactor recommendation |
|---|---:|---|
| `frontend/src/pages/FinancialAuditDetailsPage.jsx` | 1628 | Split into `useAuditDetails`, `DocumentTable`, `ReviewWorkspace`, `RuleComparison`, `FinalReport`, shared financial schema config. |
| `frontend/src/pages/LegalAuditDetailsPage.jsx` | 1445 | Same split; share document/OCR/extraction components with financial details. |
| `frontend/src/pages/RulesDocumentsPage.jsx` | 851 | Split policy form, templates, preview, list, and JSON builder utilities. |
| `frontend/src/pages/NewAuditPage.jsx` | 752 | Split financial/legal wizards, upload queue, validation utilities, shared stepper. |
| `frontend/src/pages/AIProvidersPage.jsx` | 744 | Split provider form/list, prompt form/list, hooks, provider test service. |
| `backend/src/services/legalReport.service.js` | 624 | Split payload builder, PDF renderer, Excel renderer, legal mappers. |
| `backend/src/controllers/audit.controller.js` | 620 | Split legacy reports, dashboard, objection reports. |
| `backend/src/controllers/financialAudit.controller.js` | 620 | Split CRUD/documents/OCR/extraction/rules/reports. |
| `backend/src/services/financialReport.service.js` | 566 | Split payload builder, PDF renderer, Excel renderer, financial mappers. |
| `backend/src/controllers/legalAudit.controller.js` | 548 | Split same as financial controller. |
| `frontend/src/pages/AuditListPage.jsx` | 527 | Extract shared report list/filter/export components. |
| `backend/src/services/financialRuleEngine.service.js` | 501 | Extract rule evaluators, totals calculators, policy resolver, finding writer. |
| `frontend/src/pages/ObjectionableDataPage.jsx` | 483 | Merge with financial objection page into shared generic component. |
| `backend/src/data/seed.js` | 407 | Move sample data to fixtures and make seeding explicit. |
| `frontend/src/pages/AgentWorkflowPage.jsx` | 401 | Split filters, cards, stage card, workflow hook. |

Duplicated code:

- Financial/legal controllers duplicate upload, OCR, extraction, status, and job orchestration.
- Financial/legal detail pages duplicate document tables, OCR/extraction buttons, report export, review workspace patterns.
- Financial/legal report services duplicate document summaries, extracted/corrected rows, table structures, workbook patterns.
- Policy resolution code is duplicated in both rule engines.
- Date/number/currency formatting is duplicated across frontend pages.

Dead or weakly integrated code:

- `AuditReport` model and `pdf.service.js` are legacy/generic and not part of the main financial/legal audit report flow.
- `ObjectionableItem` model is defined but not used by current objection report endpoints.
- `Document` model and `document.controller.js` generic upload/list are not connected to financial/legal workflows.
- `simulateCompletedAiJob` in `aiJob.service.js:53` is unused.
- `frontend/src/store/api/auditApi.js` is partially unused by direct Axios pages.
- `frontend/src/data/dummyData.js` is mostly demo data.

## 4. Critical Bugs

### Bug 1 - Public access to uploaded evidence

- Severity: Critical
- File path: `backend/src/app.js`
- Function/component: Express app setup
- Approx line: 37
- What happens: Any uploaded file can be fetched through `/uploads/documents/<filename>` without authentication or authorization.
- Why it happens: Express static middleware is mounted globally outside `protect`.
- How to reproduce: Log out, then open a known file URL derived from `filePath` in a document row or from `backend/uploads/documents`.
- Correct fix: Store documents outside public web root and add authenticated download/preview endpoint that verifies audit access before streaming.
- Risk of fix: Medium. Frontend preview URLs must change.

### Bug 2 - Committed secrets and live provider key material

- Severity: Critical
- File path: `backend/.env`
- Function/component: environment configuration
- Approx line: 1
- What happens: Database connection credentials and an AI provider API key are present in a local env file in the repo tree.
- Why it happens: `.env` exists in the workspace; `.gitignore` cannot prove it was never committed because this workspace is not a Git repo.
- How to reproduce: Open `backend/.env` and observe real credential-like values. Do not print or share them.
- Correct fix: Rotate exposed credentials, remove `.env` from repo/workspace sharing, use secret manager or deployment env vars, keep only `.env.example`.
- Risk of fix: Low for code, high operationally because keys/DB credentials must be rotated.

### Bug 3 - No record ownership or tenant isolation

- Severity: Critical
- File path: `backend/src/controllers/financialAudit.controller.js`, `legalAudit.controller.js`, `audit.controller.js`, `aiJob.controller.js`
- Function/component: list/get/update/delete/report endpoints
- Approx lines: financial `196`, `250`, `265`, `291`; legal `143`, `197`, `212`, `237`; audit `37`, `107`, `573`; jobs `286`
- What happens: Any authenticated user can read many audit records, documents, findings, dashboard stats, and workflow data across all companies.
- Why it happens: Queries are by `auditId` or global collections only; models lack `tenantId/companyId`.
- How to reproduce: Login as a non-admin user and call `GET /api/financial-audits`, `GET /api/legal-audits`, or known `GET /api/financial-audits/FIN-000001`.
- Correct fix: Add tenant/company ownership fields and enforce scoped query predicates in all controllers/services.
- Risk of fix: Large. Requires migration and API behavior changes.

### Bug 4 - Report exports mutate audit status through GET

- Severity: Critical
- File path: `backend/src/controllers/financialAudit.controller.js`, `backend/src/controllers/legalAudit.controller.js`
- Function/component: `downloadFinancialReportPdf`, `exportFinancialReportExcel`, `downloadLegalReportPdf`, `exportLegalReportExcel`
- Approx lines: financial `688`, `708`; legal `605`, `625`
- What happens: Merely downloading/exporting a report changes status to `Report Generated`.
- Why it happens: GET export handlers call `updateOne` after streaming.
- How to reproduce: Create an audit that has not completed rules, then call report GET URL; status changes if payload builds.
- Correct fix: Make export GET read-only. Create an explicit `POST /reports/generate` that snapshots data and sets status only after validations pass.
- Risk of fix: Medium. Frontend status assumptions must change.

### Bug 5 - Reports are not reproducible and can change after export

- Severity: Critical
- File path: `backend/src/services/financialReport.service.js`, `backend/src/services/legalReport.service.js`
- Function/component: `getFinancialReportPayload`, `getLegalReportPayload`
- Approx lines: financial `138`; legal `235`
- What happens: A report generated yesterday can differ today if documents, findings, manual corrections, policies, or current date change.
- Why it happens: Report services read live audit/document/finding data and do not persist report snapshots, rule versions, document hashes, or generated output metadata.
- How to reproduce: Export a report, edit manual review/rerun rules/delete a document, export again; old report has no immutable record.
- Correct fix: Add report snapshot model with audit snapshot, finding snapshot, policy snapshots, document hashes, generatedAt, generatedBy, and file artifact metadata.
- Risk of fix: Large. Requires schema and workflow redesign.

### Bug 6 - Rule execution is not transactional and can leave audits inconsistent

- Severity: Critical
- File path: `backend/src/services/financialRuleEngine.service.js`, `backend/src/services/legalRuleEngine.service.js`
- Function/component: `runFinancialRuleEngine`, `runLegalRuleEngine`
- Approx lines: financial `518-535`; legal `399-417`
- What happens: If findings are deleted but creation or audit update fails, prior findings can disappear while audit totals/status remain old or partial.
- Why it happens: `deleteMany`, `create`, and audit `findOneAndUpdate` are separate operations without MongoDB transactions.
- How to reproduce: Trigger an error after delete/create by causing DB validation or connectivity interruption during rule execution.
- Correct fix: Use MongoDB session transaction and idempotency/run ID; write findings and audit totals atomically.
- Risk of fix: Medium/large; requires replica set or transaction-capable Mongo configuration.

### Bug 7 - Duplicate OCR/extraction rows possible, especially legal

- Severity: High
- File path: `backend/src/controllers/legalAudit.controller.js`, `financialAudit.controller.js`
- Function/component: `mergeExtractedData`
- Approx lines: legal `114`; financial `120`
- What happens: Re-running legal OCR/extraction appends rows from the same document repeatedly. Financial tries to remove rows from same `sourceDocumentId`, but race conditions can still duplicate if two requests start from stale audit data.
- Why it happens: Legal merge has no source-document replacement. Neither path uses locks/idempotency or atomic merge.
- How to reproduce: Upload legal document with selectable PDF text, run OCR twice; review rows duplicate.
- Correct fix: Replace per-document extracted rows by `sourceDocumentId` atomically; add processing lock and idempotency key.
- Risk of fix: Medium. Existing duplicate data needs cleanup.

### Bug 8 - Incorrect recovery/objection amounts for underclaims or mismatches

- Severity: High
- File path: `backend/src/services/financialRuleEngine.service.js`
- Function/component: fuel/toll/invoice/reconciliation rules
- Approx lines: `291`, `363`, `390`, `465`, `522`
- What happens: Absolute differences become objection/recovery even when claimed amount is less than expected/verified.
- Why it happens: Uses `Math.abs(claimed - verified)` rather than recoverable overclaim amount in multiple rules.
- How to reproduce: Enter invoice claimed `100`, verified `200`; engine creates difference `100` and recovery.
- Correct fix: Separate mismatch amount from recoverable amount; use `max(claimed - verified, 0)` for recovery.
- Risk of fix: Medium. Historical totals change.

### Bug 9 - Supporting document check creates false missing-document findings

- Severity: High
- File path: `backend/src/services/financialRuleEngine.service.js`
- Function/component: `hasDocument` and claim section requirements
- Approx lines: `177`, `474-512`
- What happens: Valid uploaded documents with UI types like `Hotel Bill` work, but OCR-detected type may be `Hotel`; invoices may be uploaded as `Other Supporting Document`; this can falsely generate missing document findings.
- Why it happens: Checks exact normalized `document.documentType` against narrow expected labels; does not use `detectedDocumentType`, content hash, or row source document.
- How to reproduce: Upload a hotel document as "Other Supporting Document" and extract hotel row; run rules.
- Correct fix: Link extracted rows to source documents and validate evidence by row source/detected type/classification, not only upload dropdown label.
- Risk of fix: Medium.

### Bug 10 - Scanned PDFs, PNG/JPG receipts, DOCX, XLSX, CSV all fail processing after upload

- Severity: High
- File path: `backend/src/services/ocr.service.js`
- Function/component: `extractTextFromFile`
- Approx lines: `96-146`
- What happens: Upload accepts image/Office/CSV file types, but OCR endpoint returns 422 adapter-required for all non-selectable PDFs and images/non-PDF files.
- Why it happens: OCR implementation only parses selectable PDFs; no image OCR, DOCX/XLSX/CSV parsers, or vision model.
- How to reproduce: Upload PNG receipt or scanned PDF and click Run OCR.
- Correct fix: Add document router: PDF text extraction, OCR for scanned/image, DOCX parser, XLSX/CSV parser, and fallback vision/classification.
- Risk of fix: Large.

### Bug 11 - Frontend batch processing can race with stale state

- Severity: High
- File path: `frontend/src/pages/FinancialAuditDetailsPage.jsx`
- Function/component: batch OCR/extraction loops
- Approx lines: `772`, `833`
- What happens: Batch OCR/extraction loops over `documents` captured before each API result refreshes state. Multiple buttons can start overlapping requests, and each backend call uses stale audit data.
- Why it happens: No server-side lock; client loops sequentially but state and audit merge are not transactional.
- How to reproduce: Click batch OCR and per-document Retry rapidly, or start extraction while OCR is still refreshing.
- Correct fix: Server-side processing lock/idempotency; frontend disable all processing controls per audit while a job is running.
- Risk of fix: Medium.

### Bug 12 - Manual review overwrites extraction metadata and has no version history

- Severity: High
- File path: `backend/src/controllers/financialAudit.controller.js`, `legalAudit.controller.js`
- Function/component: `updateFinancialAudit`, `updateLegalAudit`
- Approx lines: financial `265`; legal `212`
- What happens: Saving review replaces audit `extractedData`; no old value, reviewer, timestamp per field, or change reason is stored.
- Why it happens: Audit stores mixed object only; no ManualCorrection model.
- How to reproduce: Correct a field, save review, then try to identify original OCR/AI value after further edits.
- Correct fix: Add correction records with field path, original value, corrected value, reviewer, timestamp, source document/page, confidence.
- Risk of fix: Large schema/API/frontend change.

### Bug 13 - No central backend validation, allowing invalid statuses/totals

- Severity: High
- File path: `backend/src/controllers/financialAudit.controller.js`, `legalAudit.controller.js`
- Function/component: mutable fields / update payload
- Approx lines: financial `25-41`, `265`; legal `25-39`, `212`
- What happens: Clients can update status, totals, riskScore, finalStatus, and extractedData directly within Mongoose enum/min/max constraints.
- Why it happens: Update endpoints expose business-critical mutable fields.
- How to reproduce: Send `PUT /api/financial-audits/:id` with arbitrary `riskScore` and `finalStatus`.
- Correct fix: Move status/totals/risk to server-owned transition/calculation services; validate request bodies with schemas.
- Risk of fix: Medium.

### Bug 14 - Objection report PDF route exports full parent report, not objection-only PDF

- Severity: Medium
- File path: `backend/src/controllers/audit.controller.js`
- Function/component: `exportObjectionReport`
- Approx lines: `677-708`
- What happens: `/api/audits/objection-reports/:auditId/report/pdf` calls `streamFinancialReportPdf` or `streamLegalReportPdf`, while Excel uses objection workbook for financial/legal.
- Why it happens: No objection-specific PDF renderer.
- How to reproduce: Click objection report PDF export and compare with parent report.
- Correct fix: Add objection-only PDF renderer based on objection report payload.
- Risk of fix: Medium.

### Bug 15 - Frontend route protection is not authorization

- Severity: Medium
- File path: `frontend/src/components/layout/Sidebar.jsx`, backend route files
- Function/component: navigation visibility vs API access
- Approx lines: sidebar `15-103`; routes vary
- What happens: Some UI links are hidden by role, but direct API calls may still expose data where routes lack equivalent role restrictions.
- Why it happens: Role rules are scattered. Many GET endpoints require only `protect`.
- How to reproduce: Login as Data Entry Operator and call report list/detail endpoints directly.
- Correct fix: Centralize permission policy and enforce it server-side for every endpoint.
- Risk of fix: Medium.

## 5. Security Review

Critical and high security findings:

| Issue | File reference | Risk | Concrete fix |
|---|---|---|---|
| Public document exposure | `backend/src/app.js:37`; frontend builds direct URLs in `FinancialAuditDetailsPage.jsx:491`, `LegalAuditDetailsPage.jsx:424` | Anyone with filename can fetch evidence. | Remove static upload serving; stream files from authenticated controller with audit access checks. |
| Committed/sensitive `.env` | `backend/.env`, `frontend/.env` | DB and AI provider secrets/config in workspace. | Rotate secrets; remove `.env`; use secret manager/deployment env; commit only examples. |
| Weak secret fallback | `backend/src/config/env.js:9`; `secretCrypto.js:9` | JWT and AI provider encryption can use default or same key. | Fail startup in production if JWT/encryption key missing; use separate `AI_PROVIDER_ENCRYPTION_KEY`. |
| No tenant/company isolation | audit/document/finding controllers | Cross-company data exposure. | Add `tenantId/companyId`, enforce scoped queries and indexes. |
| IDOR by `auditId`/ObjectId | `findOne({ auditId })`, `findByIdAndUpdate(req.params.id)` patterns | Users can access records by guessing IDs. | Add owner/tenant predicates to every lookup/update/delete. |
| CSRF exposure | cookie auth in `auth.controller.js:18`, CORS credentials in `app.js:32` | State-changing routes rely on cookies without CSRF token. | Add CSRF token or SameSite strategy plus origin checks; prefer POST for state changes. |
| Login brute force | `auth.controller.js:21` | No rate limiting/account lockout. | Add rate limiter, failed-login counters, audit logging. |
| Bearer token fallback | `auth.middleware.js:12` and `auditApi.js:10` | Inconsistent auth model; localStorage tokens accepted. | Remove localStorage/Bearer fallback unless API clients need it; if retained, document and secure it. |
| MIME spoofing | `upload.middleware.js:34` | `application/octet-stream` accepted if extension matches. | Sniff file content magic bytes; reject mismatches. |
| No malware scanning | upload middleware | Malicious files stored and served. | Integrate antivirus scanning/quarantine. |
| Path/filename concerns | `upload.middleware.js:10`; delete uses stored `filePath` | Stored path is trusted later for `fs.unlink`. | Store generated basename only; resolve inside upload root; verify path before unlink/stream. |
| Stack traces in dev | `error.middleware.js:17` | Sensitive internals leak in non-production deployments. | Disable stack in shared/staging env; add request IDs. |
| Sensitive AI raw output stored | `FinancialDocument.rawAiResponse`, `LegalDocument.rawAiResponse` | PII/financial/legal text may be stored indefinitely. | Add redaction/retention controls and encryption-at-rest for sensitive extraction artifacts. |
| Unsafe hard delete | `deleteFinancialAudit`, `deleteLegalAudit` | Permanent loss of evidence/findings/jobs. | Prefer soft delete/archive with retention/legal hold; restrict permanent purge. |
| Missing audit trail | no ActivityLog model | Security-relevant actions not traceable. | Add immutable activity log for login, uploads, edits, rules, exports, deletes, provider changes. |
| Cookie settings | `auth.controller.js:13-18` | Production uses `SameSite=None` with secure, but no domain/path/maxAge configurability. | Configure cookie per environment; add CSRF if cross-site cookies required. |
| CORS single origin | `app.js:32` | Better than wildcard, but no allowlist for staging/prod. | Use explicit allowlist and fail closed. |
| No NoSQL injection hardening | controllers pass query-derived filters | Mongoose helps some paths, but request bodies can contain objects in mixed fields. | Sanitize query/body operators; validate schemas. |
| No retention controls | all models | Evidence and AI text retained indefinitely. | Add retention policy, purge workflow, legal hold flags. |

## 6. Document Processing Review

Current OCR implementation is a combination of:

- Real PDF text extraction for selectable PDFs using `pdf-parse` (`backend/src/services/ocr.service.js:48`).
- Deterministic regex extraction from OCR/PDF text (`aiExtraction.service.js`).
- Optional text-only LLM extraction from OCR text (`aiProviderExtraction.service.js`).
- No real image OCR.
- No AI vision.
- No DOCX/XLSX/CSV parsing despite upload acceptance.

Behavior by document type:

| Document type | Current behavior | Status |
|---|---|---|
| Selectable PDFs | Parsed with `pdf-parse`; text is normalized; confidence estimated; type detected by keywords. | Partial/works for text PDFs. |
| Scanned PDFs | `pdf-parse` returns no text; service throws `OcrAdapterRequiredError`; controller returns 422. | Broken for scanned evidence. |
| PNG/JPG receipts | Upload accepted; OCR always throws adapter-required 422. | Broken. |
| Multi-page documents | PDF parser reports page count, but stores all text as one `pages[0]` item. | Partial; page references unreliable. |
| Excel files | Upload accepted; OCR endpoint says unsupported adapter required. | Broken. |
| DOCX files | Upload accepted; OCR endpoint says unsupported adapter required. | Broken. |
| Unknown documents | Usually classified as `Supporting Document`; extraction fallback creates generic rows. | Partial/low accuracy. |
| Handwritten documents | No handwriting OCR or vision. | Missing. |
| Low-quality images | No image OCR; no quality preprocessing. | Missing. |
| Duplicate documents | `contentHash` is calculated only during OCR and not used to prevent duplicates. | Missing. |
| Reprocessing | Financial tries per-source replacement; legal appends duplicates. No lock/idempotency. | Partial/buggy. |
| OCR confidence | Estimated from text density, not OCR model confidence. | Misleading. |
| AI extraction confidence | Model can return value, otherwise defaults to `0.85`; fallback uses `0.45`. | Weak/misleading. |
| Manual correction | Edits fixed rows and saves audit `extractedData`; no correction log. | Partial. |

Why images or scanned PDFs fail:

- `extractTextFromFile` only calls `extractTextFromPdf` for `.pdf`.
- If a PDF has no selectable text, line `105` throws `OcrAdapterRequiredError`.
- If extension is an image, line `114` constructs an adapter-required result and line `131` throws.
- Controllers convert that error to HTTP 422 with message "OCR adapter required..." (`financialAudit.controller.js:533`, `legalAudit.controller.js:452`).

## 7. Data Model Review

### `User`

Purpose: portal accounts. Important fields: name, email, password hash, role, status. Missing: tenant/company, password reset fields, MFA, lastLoginAt, failedLoginCount, passwordChangedAt, audit fields for who created/updated user. Indexes: unique email only. Risk: global user namespace and no scoped access.

### `FinancialAudit`

Purpose: parent financial audit. Important fields: auditId, companyName, branch, employeeName, department, claimMonth, auditType, status, totals, riskScore, finalStatus, extractedData, reviewCompleted, archivedAt, createdBy. Missing: tenant/company owner id, status history, review completed by/at, generated report snapshot refs, version, soft-delete reason, approval removal flag not needed, source/evidence summary, document hash set. Risk: `extractedData` mixed object can drift without schema/version.

### `LegalAudit`

Purpose: parent legal audit. Similar to financial but no archive fields. Missing: tenant, status history, review metadata, report snapshots, legal matter IDs, source/evidence links, soft delete/archive parity. Risk: current-date legal rules make results time-dependent.

### `FinancialDocument` / `LegalDocument`

Purpose: uploaded file and OCR/extraction artifacts. Important fields: auditId, documentType, fileName, filePath, mimeType, size, ocrText/status/confidence/provider, pages, contentHash, extractedData, rawAiResponse. Missing: tenant, uploader, storage key separate from file path, scan status, file signature/MIME verification, hash unique per audit, duplicate handling, source page bounding boxes, retention, encryption, soft delete. Risk: public paths, PII in raw text/AI response.

### `FinancialFinding`

Purpose: financial rule finding. Important fields: auditId, findingType, category, claimed/verified/difference, risk/severity, recoverySuggested, policy snapshot, source metadata, source document. Missing: tenant, rule execution ID, report snapshot ID, status workflow/history, reviewer resolution, version, immutable createdBy. Risk: generated findings are deleted/recreated; source document can be unset when document deleted.

### `LegalFinding`

Purpose: legal issue finding. Similar to financial, but no `sourceDocument` ObjectId. Missing: tenant, rule execution ID, document reference, version, status history, evidence page/field reference. Has index on non-existent `category` field (`LegalFinding.js:119`), likely ineffective.

### `Policy`

Purpose: active rules/policies. Important fields: policyName, auditCategory, ruleType, conditions, limits, isActive. Missing: tenant/company, version, effectiveFrom/effectiveTo first-class fields, priority, severity/action first-class fields, rule code, deterministic operator schema, created/updated by, deprecation status. Risk: UI suggests generic rules, engine only recognizes specific names/keys.

### `PromptTemplate`

Purpose: AI prompt storage. Missing: versioning, provider/model compatibility, tenant, rollback, testing metadata. Risk: changing prompt changes future extraction without snapshot in reports.

### `AIProvider`

Purpose: provider config and encrypted key. Missing: tenant, separate encryption key enforcement, secret rotation metadata, least-privilege access log, provider health history model. Risk: encryption falls back to JWT secret.

### `AiJob`

Purpose: workflow logs. Missing: job payload, idempotency key, lock ownership, retry count, queued/running worker metadata, result artifact links, tenant. Risk: not a real background job queue.

### `AuditReport`

Purpose: legacy/generic report. Not integrated with main financial/legal reports. Missing: snapshot data. Risk: misleading duplicate concept.

### `ObjectionableItem`

Purpose: legacy objection item. Not used by current objection report endpoints. Risk: dead model.

### `Document`

Purpose: generic upload. Not connected to audit documents. Missing audit linkage/tenant/security. Risk: dead or parallel document path.

## 8. Workflow Review

Create audit:

- Current implementation: frontend wizard posts to `/financial-audits` or `/legal-audits`; backend creates audit and assigns ID using `Counter`.
- Current status: partial.
- Problems: no transaction with upload; minimal validation; frontend can submit status/totals; no tenant.
- Required changes: validate DTO, server-own status/totals, add tenant, transaction or cleanup for failed upload sequence.

Upload documents:

- Current implementation: Multer saves local files; document rows created.
- Status: partial.
- Problems: public files, no scan, no content validation, duplicate hash not checked before row creation.
- Required changes: private object storage, hash-at-upload, MIME sniffing, antivirus, duplicate policy.

OCR:

- Current implementation: selectable PDF text extraction only.
- Status: partial/broken for common receipts.
- Problems: images/scanned PDFs/Office files fail; 422 expected but UX implies support.
- Required changes: document router with PDF text, OCR engine, office parsers, confidence/page evidence.

AI extraction:

- Current implementation: provider call if active provider and prompt; fallback parser otherwise.
- Status: partial.
- Problems: fallback can hide provider failure; fixed schema; no classification; no retry job queue.
- Required changes: explicit provider status, schema versioning, classification, confidence policy.

Manual correction:

- Current implementation: user edits fixed arrays and saves whole `extractedData`.
- Status: partial.
- Problems: no audit trail/correction model; stale state can overwrite; no validation.
- Required changes: field-level correction records and optimistic concurrency.

Rule comparison:

- Current implementation: deterministic services generate findings and update audit totals/status.
- Status: partial.
- Problems: no transaction, hardcoded rule mapping, wrong recovery math, no rule version.
- Required changes: transactional rule execution with snapshots and recoverable amount separation.

Objection/recovery:

- Current implementation: generated findings aggregate into objection reports dynamically.
- Status: partial.
- Problems: live data changes old objection reports; legal amount fields always zero.
- Required changes: objection report snapshot and typed recovery/exposure model.

Report generation:

- Current implementation: export current data as PDF/Excel and mark status generated.
- Status: partial.
- Problems: GET mutates state, no snapshot, PDF truncates long tables.
- Required changes: explicit generate endpoint, immutable snapshot, artifact storage.

Approval behavior to remove:

- There is no full approval workflow, but UI text such as "senior review", "final reviewer confirmation", and status names like `Review Completed` imply approval-like steps. Product should generate reports directly after validation; keep "manual correction complete" but remove any implied approval gate unless required by business rules.

## 9. Dynamic Schema Review

The application uses fixed forms.

Financial fixed sections:

- `expenseStatementEntries`
- `hotelDetails`
- `fuelDetails`
- `tollDetails`
- `invoiceDetails`

Legal fixed sections:

- `contractDetails`
- `clauseReview`
- `licenseDetails`
- `complianceDetails`
- `litigationNotice`

Behavior for new document types:

| New document type | Current behavior |
|---|---|
| Water bottle receipt | Likely becomes generic `expenseStatementEntries` or invoice-like if amount/invoice words exist. |
| Courier bill | Likely invoice or generic expense. No courier schema. |
| Parking receipt | Likely generic expense. No parking-specific fields. |
| Office stationery bill | Likely invoice if bill/invoice/vendor words exist. |
| Internet bill | Likely invoice/generic. No service-period fields. |
| Unknown local receipt | Generic row with first line/amount if text is selectable; image receipt fails OCR. |

Recommendation:

- Use document classification first.
- Use a generic invoice/receipt schema with line items for most expense evidence.
- Keep specialized schemas for hotel/fuel/toll only where policy rules need domain fields.
- Add dynamic custom fields for unknown documents.
- Store schema version per extraction and per report snapshot.
- Do not rely solely on fixed forms; they will not scale to local receipts.

## 10. Rule Engine Review

Rule storage:

- Database-driven `Policy` rows exist.
- Default hardcoded policies also exist in `backend/src/data/defaultPolicies.js`.
- Rule engines are hardcoded procedural checks that only use database policies for selected names and limits.

Rule operators:

- UI has operators like Equals, Greater Than, Missing, Duplicate.
- Backend engines do not execute generic operator definitions. They read only specific fields like `amount`, `threshold`, `mileage`, `days`.

Rule versioning:

- Missing. `policySnapshot` is stored on findings, which helps after execution, but reports are not snapshotted and policies themselves have no versions.

Activation:

- `Policy.isActive` exists and engines query active policies.

Company scoping:

- Missing.

Effective dates:

- UI stores `effectiveDate`/`expiryDate` inside mixed JSON builder, but engines do not enforce them.

Priority:

- Missing.

Severity:

- UI stores severity in mixed JSON, but financial engine mostly infers severity from amount and explicit hardcoded choices.

Deterministic vs AI rules:

- Current rule engines are deterministic only. AI is not used for rule decisions, only extraction/fallback explanation text.

Recovery/objection calculation:

- Financial uses findings' `difference`; some rules use absolute difference incorrectly.
- Legal has `recoverySuggested` but most rules default to zero, so legal "penalty exposure" is not meaningful.

Duplicate rule execution:

- Previous generated findings are deleted and recreated. This prevents accumulation but loses stable IDs and can fail non-atomically.

Rule snapshotting:

- Findings include a `policySnapshot`, but no rule execution snapshot/model and no report snapshot.

## 11. Report Integrity Review

Findings:

- Reports are not reproducible because data is read live at export time.
- Report data does not come from a persisted snapshot.
- Current live data can change old reports.
- Rule versions are not stored; only one finding-level `policySnapshot` is stored.
- Document hashes are stored after OCR in document `contentHash`, but not guaranteed for all uploads and not included prominently in reports.
- Manual corrections are stored only as final audit `extractedData`, not as change history.
- Evidence/page references are weak. `sourcePage` defaults empty, and multi-page PDF text is collapsed.
- Raw JSON can be included in Excel via `compactJson`; raw AI response is stored in DB but not directly exported.
- Confidence values can be misleading because OCR confidence is heuristic and AI confidence defaults can be arbitrary.
- PDF tables can truncate rows and tell user to export Excel for full table (`reportPdfLayout.service.js:174`).
- Report totals can become inconsistent due live data, absolute-difference recovery bugs, and dashboard aggregations over all findings.

Correct direction:

- Add `AuditReportSnapshot` model.
- Generate reports through POST, persist snapshot, then stream artifacts from snapshot.
- Include document hashes, policy versions, correction history, extraction confidence source, evidence page/row references.
- Make exports read-only after snapshot generation.

## 12. Frontend Review

Key issues:

- Component sizes are too large in workflow pages.
- API handling is split between Axios and RTK Query.
- Loading/error states exist but are local and inconsistent.
- Repeated requests and race conditions are possible in OCR/extraction/rule actions.
- Forms are mostly client-only validation.
- Tables are large and duplicated.
- Document preview uses public static URLs.
- Route protection only checks authentication; roles are mostly navigation-level.
- `auditApi.js` reads localStorage token even though auth uses httpOnly cookie.
- Build could not be verified locally because frontend dependencies are not installed.

Ten most important frontend refactors:

1. Extract shared `AuditDocumentTable` with OCR/extraction state.
2. Extract `useAuditWorkflow` hook for load/save/run/export.
3. Split financial/legal schemas into config modules.
4. Replace direct Axios calls with RTK Query or remove RTK Query and standardize on one API layer.
5. Add role-aware route guard component backed by server permission policy.
6. Replace public document URL building with authenticated preview/download API.
7. Add global in-flight job state to disable duplicate processing.
8. Add form schema validation and server error mapping.
9. Merge duplicate objection report list/detail implementations.
10. Add accessible tables, keyboard focus states, and proper empty/error/loading components.

## 13. Backend Review

Key issues:

- Controllers are too large and mix orchestration/business/data-access.
- No repository/data-access layer, though Mongoose direct use is acceptable for early stage.
- No central request validation.
- No transactions for rule execution or delete cascades.
- No real queue/background processing.
- No idempotency keys or audit-level locks.
- Logging is request logging only; no structured audit/security logs.
- Error handling returns raw error messages/stacks outside production.
- API status codes are inconsistent in places; 422 OCR error is intentional but should be classified/documented.
- Business rules are hardcoded despite UI suggesting configurable rule operators.

Ten most important backend refactors:

1. Add tenant/ownership model and scoped query middleware/service helpers.
2. Replace static uploads with authenticated document service.
3. Add request validation schemas for every route.
4. Add document ingestion service with hash, MIME sniffing, scan status, and storage abstraction.
5. Add job queue and processing locks for OCR/extraction/rules/reports.
6. Add transactional rule execution with run IDs.
7. Add report snapshot model and read-only artifact exports.
8. Split financial/legal controllers into CRUD/document/processing/report controllers.
9. Replace hardcoded rule matching with a versioned rule engine or make UI honestly match supported rules.
10. Add immutable activity log/security audit trail.

## 14. Testing Review

Existing tests:

- No unit tests found.
- No integration tests found.
- No frontend tests found.
- No E2E tests found.
- No security tests found.
- Backend `npm run build` performs only `node --check` on a subset of files.

Missing critical tests:

- Auth login/logout/me and role enforcement.
- Tenant/IDOR tests after tenant model exists.
- Upload validation: extensions, MIME spoofing, file size, path traversal, duplicate hash.
- OCR tests: selectable PDF, scanned PDF 422, PNG 422/current behavior, corrupted PDF.
- AI extraction tests: provider success, invalid JSON fallback, no provider fallback, schema validation.
- Manual correction tests: totals, metadata preservation, validation.
- Financial rule tests: DA/FA/hotel/fuel/toll/invoice/GST/duplicate/reconciliation/supporting docs.
- Legal rule tests: expiry, signature/stamp, clauses, compliance due date, notice/hearing.
- Report integrity tests: snapshot immutability, totals match findings, document hashes included.
- Frontend workflow tests for duplicate clicks/loading/error states.

Minimum critical suite:

1. Backend integration tests with Mongo memory for auth, audit CRUD, upload, OCR, extraction, rules, exports.
2. Unit tests for `financialRuleEngine.service.js` and `legalRuleEngine.service.js`.
3. Unit tests for `ocr.service.js` using fixture PDFs/images.
4. Unit tests for `aiProviderExtraction.service.js` with mocked fetch.
5. E2E tests for create audit -> upload -> OCR -> review -> rules -> report.
6. Security regression tests for unauthenticated uploads access, IDOR, CSRF/rate-limit once implemented.

## 15. Production Readiness

Readiness assessment:

- Development-ready: Yes, with caveats.
- Demo-ready: Yes for text PDFs and seeded/demo data.
- Internal-use-ready: No, unless only non-sensitive demo data is used.
- Production-ready: No.
- Enterprise-ready: No.

Scores:

| Area | Score / 10 | Explanation |
|---|---:|---|
| Security | 2 | Public uploads, committed secrets, no tenant isolation, no CSRF/rate limit/audit trail. |
| Architecture | 4 | Clear MERN structure but large controllers/pages and mixed concerns. |
| Maintainability | 4 | Duplicate financial/legal code and hardcoded rule mappings. |
| OCR/document processing | 2 | Selectable PDF extraction only; common receipts fail. |
| AI extraction | 4 | Provider integration exists, but text-only, fallback-heavy, fixed schemas. |
| Audit accuracy | 3 | Deterministic checks exist, but recovery math and evidence matching issues undermine trust. |
| Data integrity | 2 | No transactions, snapshots, correction history, tenant fields, or immutable reports. |
| Performance | 4 | OK for small demos; workflow/dashboard queries scan/aggregate broadly and processing is synchronous. |
| Testing | 0 | No tests present. |
| Production readiness | 2 | Can run as a demo; not safe for real sensitive audits. |

## 16. Prioritized Remediation Plan

### P0 - Immediate critical fixes

| Problem | Files affected | Proposed solution | Dependencies | Complexity | DB migration | API changes | Frontend changes | Testing required |
|---|---|---|---|---|---|---|---|---|
| Public uploads | `app.js`, detail pages, document controllers | Remove static serving; add authenticated stream endpoint. | Auth/authorization policy | Medium | No | Yes | Yes | Auth + IDOR file access tests |
| Secrets in `.env` | `backend/.env`, deployment config | Rotate secrets and remove env files from shared repo. | Ops access | Small | No | No | No | Secret scanning |
| No tenant isolation | All models/controllers/services | Add tenant/company ownership and scoped queries. | Product tenant model | Large | Yes | Yes | Yes | IDOR/tenant integration tests |
| Report GET mutates status | export controllers | Make GET read-only; add explicit generate endpoint. | Status transition service | Medium | Maybe | Yes | Yes | Export/status tests |
| Non-transactional rule execution | rule services | Use session transactions and rule run IDs. | Mongo transaction support | Medium | Yes | Minimal | Minimal | Failure rollback tests |

### P1 - Core architecture fixes

| Problem | Files affected | Proposed solution | Dependencies | Complexity | DB migration | API changes | Frontend changes | Testing required |
|---|---|---|---|---|---|---|---|---|
| No report snapshots | report services, models | Add snapshot/artifact models. | P0 status fix | Large | Yes | Yes | Yes | Snapshot immutability tests |
| No central validation | controllers | Add schema validation middleware. | DTO definitions | Medium | No | Yes | Yes for error display | Request validation tests |
| No processing locks/idempotency | OCR/extraction/rule endpoints | Add job IDs, idempotency keys, audit/document locks. | Job model changes | Large | Yes | Yes | Yes | Double-click/race tests |
| Oversized controllers/pages | major files | Split by workflow and shared components. | Test coverage | Medium | No | No | Yes | Regression/E2E |
| Hard delete | delete controllers | Implement archive/soft delete plus retention policy. | Tenant/audit log | Medium | Yes | Yes | Yes | Delete/archive tests |

### P2 - Accuracy and workflow improvements

| Problem | Files affected | Proposed solution | Dependencies | Complexity | DB migration | API changes | Frontend changes | Testing required |
|---|---|---|---|---|---|---|---|---|
| Weak OCR | `ocr.service.js` | Add OCR/image/Office parsers and classification. | Storage/router | Large | Yes for metadata | Yes | Yes | File-processing tests |
| Fixed schemas | models, detail pages, extraction | Add document classification + dynamic schema/line items/custom fields. | OCR/classification | Large | Yes | Yes | Yes | Schema migration tests |
| Incorrect recovery math | `financialRuleEngine.service.js` | Separate mismatch, objection, recovery fields. | Rule model update | Medium | Yes | Yes | Yes | Rule amount tests |
| Rule UI/backend mismatch | `RulesDocumentsPage.jsx`, rule services | Implement generic operator engine or constrain UI to supported rules. | Policy schema | Large | Yes | Yes | Yes | Rule engine tests |
| Missing correction history | audit/document models/controllers | Add `ManualCorrection` model. | Snapshot model | Medium | Yes | Yes | Yes | Correction history tests |

### P3 - Scalability and polish

| Problem | Files affected | Proposed solution | Dependencies | Complexity | DB migration | API changes | Frontend changes | Testing required |
|---|---|---|---|---|---|---|---|---|
| Synchronous processing | processing controllers | Queue workers and retry policies. | Job/idempotency model | Large | Yes | Yes | Yes | Worker tests |
| Dashboard/workflow global scans | dashboard/job controllers | Add aggregate collections/read models. | Tenant model | Medium | Yes | Maybe | No | Performance tests |
| Accessibility and consistency | frontend pages/components | Standardize tables/forms/buttons/toasts. | Component split | Medium | No | No | Yes | UI tests |
| Deployment readiness | config/package/docker | Add Docker/env validation/health/readiness. | Env policy | Medium | No | No | No | Deployment smoke tests |

## 17. Safe Implementation Order

1. Rotate secrets and remove local `.env` secrets from shared code paths.
2. Disable public static upload serving and add authenticated file streaming.
3. Add activity/security audit log model.
4. Add tenant/company ownership fields and scoped query enforcement.
5. Add backend request validation.
6. Add document storage abstraction, content hash at upload, MIME sniffing, scan status.
7. Add processing job/lock/idempotency infrastructure.
8. Add OCR/document routing for PDF text, scanned/image OCR, DOCX, XLSX, CSV.
9. Add dynamic document classification and generic invoice/receipt line-item schema.
10. Add manual correction model and review workspace versioning.
11. Fix financial recovery/objection calculations.
12. Refactor rule engine to versioned deterministic execution with snapshots.
13. Add transactional rule execution.
14. Add report snapshot model and explicit report generation.
15. Refactor PDF/Excel exports to read snapshots only.
16. Move processing to queues with retries.
17. Split frontend workflow pages into reusable components/hooks.
18. Add critical backend unit/integration tests.
19. Add frontend/E2E workflow tests.
20. Add deployment config, health/readiness checks, monitoring, and retention jobs.

## 18. Files That Must Be Changed First

| # | File | Why it should change | What should change | Dependencies | Risk |
|---:|---|---|---|---|---|
| 1 | `backend/.env` | Contains sensitive config/key material. | Remove from repo/shared workspace and rotate values. | Ops | Low code / high ops |
| 2 | `backend/src/app.js` | Public upload exposure. | Remove static uploads; mount secure routes. | Auth | Medium |
| 3 | `backend/src/middleware/auth.middleware.js` | Needs scoped access policy support. | Add tenant/permission context; reconsider Bearer fallback. | Tenant model | Medium |
| 4 | `backend/src/middleware/upload.middleware.js` | Upload security. | Private storage, sniffing, scan state, hash. | Storage service | Medium |
| 5 | `backend/src/models/FinancialAudit.js` | Core ownership/integrity. | Add tenant, statusHistory, reportSnapshot refs, version. | Migration | High |
| 6 | `backend/src/models/LegalAudit.js` | Same as financial, archive parity. | Add tenant/archive/statusHistory/version. | Migration | High |
| 7 | `backend/src/models/FinancialDocument.js` | Evidence security/integrity. | Add tenant, uploader, storageKey, hash unique, scan status. | Storage migration | High |
| 8 | `backend/src/models/LegalDocument.js` | Same as financial document. | Same changes. | Storage migration | High |
| 9 | `backend/src/controllers/financialAudit.controller.js` | Critical orchestration bugs. | Split and add scoped queries/locks/validation. | New services | High |
| 10 | `backend/src/controllers/legalAudit.controller.js` | Same as financial. | Split and add scoped queries/locks/validation. | New services | High |
| 11 | `backend/src/services/ocr.service.js` | OCR limitation. | Add router and adapter interfaces. | Storage/doc metadata | Medium |
| 12 | `backend/src/services/financialRuleEngine.service.js` | Amount/data integrity bugs. | Fix math, transactions, run IDs, snapshots. | Rule model | High |
| 13 | `backend/src/services/legalRuleEngine.service.js` | Reproducibility and transactions. | Snapshot rule date, transactions, run IDs. | Rule model | High |
| 14 | `backend/src/models/Policy.js` | Rule versioning/scoping missing. | Add tenant, version, effective dates, priority, ruleCode. | Migration | High |
| 15 | `backend/src/services/financialReport.service.js` | Live report data. | Read from snapshots, not live state. | Snapshot model | High |
| 16 | `backend/src/services/legalReport.service.js` | Same as financial report. | Read from snapshots. | Snapshot model | High |
| 17 | `backend/src/controllers/audit.controller.js` | Objection reports live/large. | Move to snapshot-backed objection service. | Snapshot model | High |
| 18 | `frontend/src/pages/FinancialAuditDetailsPage.jsx` | Huge/racy UI. | Split and use job state/secure document URLs. | API changes | Medium |
| 19 | `frontend/src/pages/LegalAuditDetailsPage.jsx` | Same as financial. | Split and use shared workflow components. | API changes | Medium |
| 20 | `frontend/src/services/api.js` / `frontend/src/store/api/auditApi.js` | API inconsistency/localStorage token. | Standardize API client, remove localStorage token fallback. | Auth decision | Medium |

## 19. Questions and Unknowns

- Whether this workspace's `.env` files were actually committed cannot be confirmed because there is no Git repository metadata.
- Whether the exposed AI provider key is live cannot be confirmed without using it; it should still be rotated.
- Intended tenant model is unknown: company, branch, customer, or single-tenant deployment.
- Whether legal audit should ever include monetary penalty exposure is not defined.
- Whether "approval" language is required by business process is unclear; current product brief says reports should generate directly.
- Required OCR provider/engine is not specified.
- Required AI provider list and data residency requirements are unknown.
- Expected report legal format/regulatory standard is unknown.
- Retention requirements for uploaded evidence and AI raw responses are unknown.
- Whether uploads should live on local disk, S3-compatible storage, SharePoint/Drive, or another DMS is unknown.
- No deployment target is present, so production env, TLS/proxy, logging, and monitoring requirements cannot be verified.
- No real sample user journey/test data beyond seed/demo rows is provided.

## 20. Changes Implemented Since Audit

This section records the changes completed after the original audit report was written. It does not erase the original findings; it marks which findings have been addressed or partially addressed so future remediation can continue from the current state.

### 20.1 Environment and Secrets

| Area | Current change | Files affected | Status | Remaining work |
|---|---|---|---|---|
| Env parsing and validation | Added Zod-based parsing for URLs, MongoDB URI, numbers, booleans, enums, required secrets, Redis, storage, OCR, AI credentials, and seed variables. | `backend/src/config/env.js` | Implemented | Add deployment-specific secret injection in hosting environment. |
| JWT secret | Replaced local placeholder/invalid value with a generated local secret without printing it. Production startup rejects missing/placeholder/insecure values. | `backend/.env`, `backend/src/config/env.js` | Implemented locally | Rotate any previously exposed JWT secret in real deployments. |
| AI provider encryption key | Replaced local provider-key misuse with a dedicated generated local secret. Validation rejects values that look like provider API keys. | `backend/.env`, `backend/src/config/env.js`, `backend/src/utils/secretCrypto.js` | Implemented locally | Existing provider keys encrypted with the old key must be re-entered. |
| JWT/encryption separation | Removed fallback from `AI_PROVIDER_ENCRYPTION_KEY` to `JWT_SECRET`. | `backend/src/utils/secretCrypto.js` | Implemented | None, except re-entering old provider keys. |
| Env examples | Replaced examples with safe placeholders and added blank `OPENROUTER_API_KEY=`. | `backend/.env.example`, `frontend/.env.example` | Implemented | Keep examples placeholder-only. |
| Git ignores | Real `.env` variants and local login credential files are ignored while `.env.example` remains trackable. | `.gitignore`, `backend/.gitignore`, `frontend/.gitignore` | Implemented | Workspace is not a Git repo, so committed history still cannot be verified. |
| Startup logging | Startup summary shows enabled services and booleans only, not secret values. DB connection logging no longer prints host. | `backend/src/server.js`, `backend/src/config/db.js`, `backend/src/config/env.js` | Implemented | Centralize structured logging later. |
| Seed data | Normal backend startup no longer seeds data; `npm run seed:dev` is explicit. Seed no longer creates AI providers or stores provider API keys. | `backend/src/server.js`, `backend/src/data/seed.js`, `backend/src/scripts/seedDevelopmentData.js`, `backend/package.json` | Implemented | Decide whether production seed/bootstrap should exist separately. |
| Demo credentials | Removed hardcoded default admin credential from source/UI. Created ignored local-only admin credential file for development without printing it. | `backend/src/data/dummyData.js`, `frontend/src/pages/LoginPage.jsx`, `backend/.local-login.txt` | Implemented locally | Delete/rotate local login file after use on shared machines. |

### 20.2 OpenRouter and AI Provider Integration

| Area | Current change | Files affected | Status | Remaining work |
|---|---|---|---|---|
| Provider kind | Added `openrouter` provider kind while preserving older name-based inference for existing providers. | `backend/src/models/AIProvider.js`, `backend/src/services/aiProviderGateway.service.js` | Implemented | Optional migration can backfill `providerKind` on old records. |
| OpenRouter endpoint | Added default OpenRouter base URL and OpenAI-compatible chat completions path when no custom base URL is supplied. | `backend/src/services/aiProviderGateway.service.js`, `backend/src/services/aiProviderExtraction.service.js` | Implemented | Validate real production model/key after key rotation. |
| Configurable models | Model ID remains admin-configurable and accepts provider-prefixed values such as OpenRouter model IDs. | `backend/src/controllers/aiConfig.controller.js`, `frontend/src/pages/AIProvidersPage.jsx` | Implemented | No task-based routing redesign was attempted. |
| Optional generation settings | Added optional `maxTokens` and `temperature` fields. | `backend/src/models/AIProvider.js`, `backend/src/controllers/aiConfig.controller.js`, `backend/src/services/aiProviderGateway.service.js`, `frontend/src/pages/AIProvidersPage.jsx` | Implemented | Add per-task defaults later if product routing is defined. |
| Encrypted key priority | Provider database key is preferred; `OPENROUTER_API_KEY` is optional fallback; OpenAI key is not treated as OpenRouter. | `backend/src/services/aiProviderGateway.service.js`, `backend/src/config/env.js` | Implemented | Rotate external key and configure through UI/API. |
| Write-only keys | Raw API keys are encrypted on write and not returned in provider responses. Responses include safe `keyStatus`/`keyConfigured`. | `backend/src/controllers/aiConfig.controller.js`, `backend/src/models/AIProvider.js` | Implemented | Add audit trail for key replacement events later. |
| Re-entry safety | If old encrypted provider keys cannot be decrypted after key rotation, API reports `keyStatus: "reentry_required"` rather than crashing. | `backend/src/services/aiProviderGateway.service.js`, `backend/src/controllers/aiConfig.controller.js` | Implemented | Admin must replace affected keys. |
| Provider testing | Test endpoint uses stored encrypted key or OpenRouter env fallback, performs a low-cost OpenAI-compatible request, and returns sanitized success/failure. | `backend/src/controllers/aiConfig.controller.js`, `backend/src/services/aiProviderGateway.service.js` | Implemented | Successful real-key test still requires a valid rotated OpenRouter key and available model. |
| Failure classification | Provider test distinguishes authentication failure, invalid model, rate limit, timeout, provider unavailable, and generic request failure. | `backend/src/services/aiProviderGateway.service.js` | Implemented | Expand mapping as upstream providers require. |
| Rate limiting | Added in-memory rate limiting to provider test endpoint. | `backend/src/middleware/rateLimit.middleware.js`, `backend/src/routes/aiConfig.routes.js` | Implemented | Replace with Redis/distributed rate limiting for multi-instance deployments. |
| Admin authorization | AI provider routes remain protected by `protect` and `authorize(ROLES.ADMIN)`. | `backend/src/routes/aiConfig.routes.js` | Verified/kept | Tenant/company isolation remains unresolved. |
| Provider deletion | Added admin delete endpoint and UI action. | `backend/src/routes/aiConfig.routes.js`, `backend/src/controllers/aiConfig.controller.js`, `frontend/src/pages/AIProvidersPage.jsx` | Implemented | Consider soft delete/audit trail before production. |

### 20.3 Frontend Changes

| Area | Current change | Files affected | Status | Remaining work |
|---|---|---|---|---|
| Login page | Removed prefilled/default credential display. | `frontend/src/pages/LoginPage.jsx` | Implemented | Add onboarding/admin bootstrap flow later. |
| AI Providers page | Added provider kind selector, OpenRouter suggestion, optional max tokens/temperature inputs, key status badge, and provider delete action. | `frontend/src/pages/AIProvidersPage.jsx` | Implemented | Page remains large and should still be refactored later. |
| Frontend build | Frontend build now passes. | `frontend/package-lock.json`, `frontend/dist/*` generated by build | Verified | Build warns about a large JS chunk. |

### 20.4 Tests Added

| Test file | Coverage added |
|---|---|
| `backend/src/config/env.test.js` | Missing production secrets, invalid env values, development defaults, JWT/encryption separation, rejection of provider-key-looking encryption values, optional OpenRouter env credential validation. |
| `backend/src/utils/secretCrypto.test.js` | Dedicated-key encryption/decryption and failure when decrypting with JWT secret. |
| `backend/src/services/aiProviderGateway.service.test.js` | OpenRouter default endpoint, unsafe provider URL rejection, undecryptable key re-entry status, sanitized invalid-model error classification. |

Current backend test result: 12 tests passing.

### 20.5 Verification Performed

- `npm run build` in `backend`: passed.
- `npm test` in `backend`: passed, 12 tests.
- `npm run seed:dev` in `backend`: passed; no AI provider API keys were seeded.
- `npm run build` in `frontend`: passed with existing large chunk warning.
- Backend was started temporarily and `/api/health` returned 200.
- `GET /api/auth/me` returned 401 before login, which is expected.
- Local admin credential in `backend/.local-login.txt` is ignored and verified against the same password hash path used by login.
- Local admin API login succeeded without printing credentials.
- OpenRouter provider record was saved through the API without returning the raw key.
- Invalid OpenRouter key test returned sanitized authentication failure and did not return the raw key.
- Temporary OpenRouter verification provider was deleted after the check.

### 20.6 Findings Addressed or Reduced

| Original issue | Current status |
|---|---|
| Real secrets in `.env` / unsafe defaults | Partially addressed locally and in validation. External rotation still required. |
| `JWT_SECRET` used as AI provider encryption fallback | Addressed. |
| AI provider key stored in wrong env variable | Addressed locally; validation now rejects this. |
| Demo credentials hardcoded/displayed | Addressed for source/UI; ignored local credential exists for development. |
| Silent seed on normal startup | Addressed. |
| No backend tests | Addressed partially with focused backend tests. |
| AI provider testing exposes/saves unsafe errors | Reduced with sanitization and classification. |
| Provider test endpoint has no rate limiting | Reduced with in-memory limiter. |
| OpenRouter not first-class | Addressed for provider configuration, testing, and extraction path. |

### 20.7 Remaining High-Risk Items

- Rotate the exposed MongoDB credential in MongoDB Atlas.
- Rotate the exposed OpenRouter/API provider key in the provider dashboard.
- Clear or rotate any machine/process-level `OPENROUTER_API_KEY` if it is the exposed key.
- Re-enter AI provider keys through the encrypted AI Providers UI/API after `AI_PROVIDER_ENCRYPTION_KEY` rotation.
- Public upload exposure remains unresolved.
- Tenant/company isolation and IDOR risks remain unresolved.
- Report snapshot integrity remains unresolved.
- Rule engine versioning, deterministic execution snapshots, and transaction safety remain unresolved.
- OCR still only extracts selectable PDF text; scanned PDFs/images still need OCR adapters.
- Frontend workflow pages remain too large and should still be refactored.

## Console Summary

- Total files reviewed: 112 source/config files, plus generated artifacts/uploads/logs/manifests inspected for context
- Total source lines reviewed: approximately 18,085
- Critical issues found: 6
- High issues found: 9
- Medium issues found: 14
- Low issues found: 10
- Implementation update added: 2026-07-10
- Current backend tests: 12 passing
- Current backend build: passing
- Current frontend build: passing with large chunk warning
- Report file location: `C:\Users\Rajde\OneDrive\Desktop\audit-portal\CODEBASE_AUDIT_REPORT.md`
