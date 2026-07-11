import { Router } from "express";
import {
  archiveFinancialAudit,
  createFinancialAudit,
  deleteFinancialAudit,
  deleteFinancialDocument,
  downloadFinancialReportPdf,
  exportFinancialReportExcel,
  getFinancialAuditDetails,
  listFinancialAudits,
  listFinancialDocuments,
  runFinancialAuditRules,
  updateFinancialAudit,
  uploadFinancialDocuments
} from "../controllers/financialAudit.controller.js";
import { startLegacyFinancialDocumentProcessing } from "../controllers/documentProcessing.controller.js";
import { startLegacyFinancialDocumentExtraction } from "../controllers/documentExtraction.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { upload } from "../middleware/upload.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect);

router
  .route("/")
  .get(listFinancialAudits)
  .post(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), createFinancialAudit);

router
  .route("/:auditId")
  .get(getFinancialAuditDetails)
  .put(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), updateFinancialAudit)
  .delete(authorize(ROLES.ADMIN), deleteFinancialAudit);

router.patch(
  "/:auditId/archive",
  authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
  archiveFinancialAudit
);

router.post(
  "/:auditId/run-rules",
  authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
  runFinancialAuditRules
);

router.get("/:auditId/report/pdf", downloadFinancialReportPdf);
router.get("/:auditId/report/excel", exportFinancialReportExcel);

router
  .route("/:auditId/documents")
  .get(listFinancialDocuments)
  .post(
    authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
    upload.array("documents", 10),
    uploadFinancialDocuments
  );

router.post(
  "/:auditId/documents/:documentId/extract",
  authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY),
  startLegacyFinancialDocumentExtraction
);

router
  .route("/:auditId/documents/:documentId")
  .post(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), startLegacyFinancialDocumentProcessing)
  .delete(authorize(ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY), deleteFinancialDocument);

export default router;
