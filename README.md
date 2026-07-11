# AI Audit Report Generator

A complete MERN scaffold for a role-based audit reporting portal.

## Stack

- Frontend: React, Vite, Tailwind CSS, React Router
- Backend: Node.js, Express, MongoDB, Mongoose
- Auth: JWT
- Uploads: Multer
- Reports: PDFKit

## Demo users

- `admin@audit.com` - Admin - `Admin@123`

## Run backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

The API runs at `http://localhost:5000/api`.

MongoDB defaults to `mongodb://127.0.0.1:27017/ai-audit-report-generator`. In development, the server still starts if MongoDB is unavailable and `/api/health` reports the database state.

## Run frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

The app runs at `http://localhost:5173`.

The login screen uses the backend API. JWTs are stored in an `httpOnly` cookie and restored through `/api/auth/me`.

## Financial audit API

All routes require login.

- `POST /api/financial-audits` - create financial audit
- `GET /api/financial-audits` - list financial audits
- `GET /api/financial-audits/:auditId` - get audit details with documents and findings
- `PUT /api/financial-audits/:auditId` - update financial audit
- `DELETE /api/financial-audits/:auditId` - delete financial audit
- `POST /api/financial-audits/:auditId/documents` - upload files with multipart field `documents`
- `GET /api/financial-audits/:auditId/documents` - list uploaded documents
- `DELETE /api/financial-audits/:auditId/documents/:documentId` - delete uploaded document

OCR fields exist on uploaded financial documents, but OCR processing is intentionally not implemented yet.
