import { Router } from "express";
import {
  createLegalAudit,
  deleteLegalAudit,
  deleteLegalDocument,
  downloadLegalReportPdf,
  exportLegalReportExcel,
  getLegalAuditDetails,
  listLegalAudits,
  listLegalDocuments,
  runLegalAuditRules,
  updateLegalAudit,
  uploadLegalDocuments
} from "../controllers/legalAudit.controller.js";
import { startLegacyLegalDocumentProcessing } from "../controllers/documentProcessing.controller.js";
import { startLegacyLegalDocumentExtraction } from "../controllers/documentExtraction.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { upload } from "../middleware/upload.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect);

router
  .route("/")
  .get(listLegalAudits)
  .post(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), createLegalAudit);

router
  .route("/:auditId")
  .get(getLegalAuditDetails)
  .put(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), updateLegalAudit)
  .delete(authorize(ROLES.ADMIN, ROLES.AUDITOR), deleteLegalAudit);

router.post(
  "/:auditId/run-rules",
  authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
  runLegalAuditRules
);

router.get("/:auditId/report/pdf", downloadLegalReportPdf);
router.get("/:auditId/report/excel", exportLegalReportExcel);

router
  .route("/:auditId/documents")
  .get(listLegalDocuments)
  .post(
    authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
    upload.array("documents", 10),
    uploadLegalDocuments
  );

router.post(
  "/:auditId/documents/:documentId/extract",
  authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
  startLegacyLegalDocumentExtraction
);

router
  .route("/:auditId/documents/:documentId")
  .post(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), startLegacyLegalDocumentProcessing)
  .delete(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), deleteLegalDocument);

export default router;
