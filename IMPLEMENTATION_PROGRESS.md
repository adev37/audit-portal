# Implementation Progress

## Task
Fix secrets and environment configuration before other feature work, then add proper OpenRouter provider support.

## Files Changed
- `backend/.env`
  - Removed old commented sensitive values.
  - Replaced local `JWT_SECRET` and `AI_PROVIDER_ENCRYPTION_KEY` with newly generated local secrets without printing them.
  - Removed provider API key usage as the AI provider encryption key.
  - Added optional blank `OPENROUTER_API_KEY` without changing `MONGODB_URI`.
- `backend/.local-login.txt`
  - Created an ignored local-only development admin credential file.
  - The credential was not printed in chat or command output.
- `backend/src/config/env.js`
  - Replaced unvalidated dotenv access with Zod parsing and validation.
  - Added production failure for missing `MONGODB_URI`, `FRONTEND_ORIGIN`, `JWT_SECRET`, and `AI_PROVIDER_ENCRYPTION_KEY`.
  - Added validation for URLs, MongoDB URIs, numbers, booleans, enums, required secrets, Redis settings, storage settings, and seed settings.
  - Added validation that `AI_PROVIDER_ENCRYPTION_KEY` cannot look like a provider API key.
  - Added optional `OPENROUTER_API_KEY` validation and sanitized startup boolean only.
  - Added redaction helper and startup summary without secret values.
- `backend/src/models/AIProvider.js`
  - Added `openrouter` provider kind support.
  - Added optional `maxTokens` and `temperature` provider settings.
  - Added safe key status fields in provider JSON responses.
- `backend/src/utils/secretCrypto.js`
  - Removed JWT fallback for AI provider encryption.
  - Added dedicated-key encryption/decryption helpers used by tests.
- `backend/src/server.js`
  - Removed automatic seeding during normal startup.
  - Added non-sensitive startup summary logging.
- `backend/src/config/db.js`
  - Switched to validated MongoDB config.
  - Removed database host printing and sanitized connection error logs.
- `backend/src/app.js`
  - Switched CORS origin and upload static root to validated env config.
- `backend/src/controllers/auth.controller.js`
  - Switched cookie settings to validated env config.
- `backend/src/controllers/aiConfig.controller.js`
  - Sanitized provider connection failure messages before storing/logging them.
  - Added provider-kind validation, OpenRouter key handling, safe key status responses, optional generation settings, and provider delete support.
- `backend/src/services/aiProviderExtraction.service.js`
  - Sanitized AI extraction fallback messages before storing them.
  - Added OpenRouter-compatible extraction through the shared OpenAI-compatible chat completion path.
  - Added safe fallback when stored provider keys require re-entry.
- `backend/src/services/aiProviderGateway.service.js`
  - Added shared OpenRouter/OpenAI-compatible provider utilities.
  - Added provider base URL validation, SSRF-reduction checks, env fallback for `OPENROUTER_API_KEY`, sanitized error classification, and low-cost provider testing.
- `backend/src/middleware/rateLimit.middleware.js`
  - Added in-memory rate limiting for provider test endpoints.
- `backend/src/middleware/upload.middleware.js`
  - Switched document upload root to validated `UPLOAD_DIR`.
- `backend/src/data/seed.js`
  - Removed hardcoded demo passwords.
  - Removed AI provider/API key seeding.
  - Made demo user creation explicit through `DEV_SEED_*` variables.
- `backend/src/data/dummyData.js`
  - Removed hardcoded default admin credential.
- `backend/src/scripts/seedDevelopmentData.js`
  - Added explicit development seed command entry point.
- `backend/.env.example`
  - Replaced with safe, non-sensitive example variables.
  - Added blank `OPENROUTER_API_KEY=`.
- `frontend/.env.example`
  - Kept only non-sensitive frontend API URL example.
- `.gitignore`, `backend/.gitignore`, `frontend/.gitignore`
  - Ensured real `.env` variants are ignored while `.env.example` files remain trackable.
  - Added ignored local login credential file patterns.
- `frontend/src/pages/LoginPage.jsx`
  - Removed prefilled and displayed demo credentials.
- `frontend/src/pages/AIProvidersPage.jsx`
  - Added provider kind selection with OpenRouter support.
  - Added optional max tokens and temperature fields.
  - Added key status display and provider delete action.
- `backend/package.json`, `backend/package-lock.json`
  - Added `zod`, backend tests, explicit seed command, and expanded syntax check.
- `backend/src/config/env.test.js`
  - Added environment validation tests.
- `backend/src/utils/secretCrypto.test.js`
  - Added dedicated encryption key tests.
- `backend/src/services/aiProviderGateway.service.test.js`
  - Added OpenRouter endpoint, URL validation, re-entry status, and sanitized invalid-model error tests.

## Packages Installed
- Backend: `zod`

## Database Changes
- No migration script required.
- `AIProvider` schema now accepts `providerKind`, `maxTokens`, and `temperature`.
- Existing provider records are not deleted; old records can be inferred by provider name/base URL and will report `keyStatus: "reentry_required"` if their encrypted key cannot be decrypted.
- A temporary OpenRouter verification provider was created and deleted during API verification.
- Normal backend startup no longer seeds users, audits, policies, findings, prompt templates, or AI providers.

## Endpoints Added/Changed
- Authentication cookie behavior now comes from validated environment settings.
- CORS origin now comes from `FRONTEND_ORIGIN` with backward-compatible `CLIENT_URL` support.
- `GET /api/ai-config/providers` now returns safe key status metadata and never returns raw keys.
- `POST /api/ai-config/providers` and `PUT /api/ai-config/providers/:id` accept `providerKind`, `maxTokens`, and `temperature`.
- `POST /api/ai-config/providers/:id/test` uses sanitized provider testing and rate limiting.
- `DELETE /api/ai-config/providers/:id` was added for admin provider deletion.

## Tests Added
- Missing production secrets fail validation.
- Invalid URL/number/boolean/enum-dependent values fail validation.
- Development startup can use safe non-secret defaults when required secrets are supplied.
- `AI_PROVIDER_ENCRYPTION_KEY` cannot equal `JWT_SECRET`.
- `AI_PROVIDER_ENCRYPTION_KEY` cannot be a provider API key.
- `OPENROUTER_API_KEY` is optional but must be an OpenRouter credential when present.
- OpenRouter providers use the default OpenRouter chat completions endpoint when no custom base URL is supplied.
- Unsafe production provider URLs are rejected.
- Undecryptable stored provider keys return re-entry status instead of crashing.
- Invalid-model provider errors are classified and sanitized.
- Provider secret encryption/decryption works with the dedicated encryption key.
- Provider secrets cannot be decrypted with the JWT secret.

## Commands Executed
- `npm install zod` in `backend`
- `npm run build` in `backend` - passed
- `npm test` in `backend` - passed, 12 tests
- `npm run seed:dev` in `backend` - passed
- `npm run build` in `frontend` - passed, with existing large chunk warning
- Direct backend env-load check - passed
- Created/updated local development admin account without printing credentials
- Verified local development admin credential directly against the database hash - passed
- Started backend temporarily and verified health, expected pre-login `401`, local admin login success, secure OpenRouter provider save, sanitized invalid-key provider test failure, and cleanup
- Source scans for hardcoded demo credentials, seed provider variables, old JWT/encryption fallbacks, and common API key patterns

## Remaining Risks
- Existing deployed MongoDB credentials, JWT secrets, AI provider keys, and any previous provider encryption key must be manually rotated. This implementation does not rotate credentials programmatically.
- The MongoDB connection string and AI provider API key that were visible locally must be rotated in their external accounts. The repository cannot rotate those credentials without access to the MongoDB and provider dashboards.
- A machine/process-level `OPENROUTER_API_KEY` is currently present outside `backend/.env`; rotate it if it is the exposed key and clear/update it in the operating-system environment as needed.
- A local development admin credential exists in `backend/.local-login.txt`. Delete or rotate it after use, especially on shared machines.
- Existing AI provider secrets encrypted with the previous JWT-derived key will not decrypt after setting a new `AI_PROVIDER_ENCRYPTION_KEY`; they should be re-entered through the AI provider UI/API after rotation.
- Existing local `.env` files may still contain old variables. They are ignored by Git, but operators must update them to the new variable names before startup.
- A successful OpenRouter provider test with a real model was not performed because a rotated valid OpenRouter key/model was not available inside the repo.
- Static upload exposure was not redesigned in this task; only storage configuration was centralized.

## Manual Configuration Required
- Set `JWT_SECRET` to a unique random value of at least 32 characters.
- Set `AI_PROVIDER_ENCRYPTION_KEY` to a different unique random value of at least 32 characters.
- Set `MONGODB_URI` in production.
- Set `FRONTEND_ORIGIN` in production.
- Set cookie variables appropriate for deployment, especially `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` for cross-site HTTPS deployments.
- Configure `REDIS_*`, `STORAGE_*`, and optional OCR/AI provider credentials only when those services are actually used.
- Prefer entering OpenRouter keys through the encrypted AI provider UI/API. Use `OPENROUTER_API_KEY` only as an optional fallback.
- Re-enter existing AI provider keys after rotating `AI_PROVIDER_ENCRYPTION_KEY`.
- Rotate the exposed OpenRouter key in the OpenRouter dashboard, then configure the new key through the AI Providers page.
- For development seed data, run `npm run seed:dev` explicitly and provide `DEV_SEED_*` variables if demo users should be created.
