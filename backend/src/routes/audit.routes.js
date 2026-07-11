import { Router } from "express";
import {
  createReport,
  downloadReportPdf,
  exportObjectionReport,
  getDashboardStats,
  getObjectionableData,
  getObjectionReportDetails,
  getObjectionReports,
  getReport,
  listReports
} from "../controllers/audit.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect);

router.get("/stats", getDashboardStats);
router.get("/reports", listReports);
router.post("/reports", authorize(ROLES.ADMIN, ROLES.AUDITOR), createReport);
router.get("/reports/:id", getReport);
router.get("/reports/:id/pdf", downloadReportPdf);
router.get("/objectionable-data", getObjectionableData);
router.get("/objection-reports", getObjectionReports);
router.get("/objection-reports/:auditId/report/:format", exportObjectionReport);
router.get("/objection-reports/:auditId", getObjectionReportDetails);

export default router;
