import { Router } from "express";
import {
  getDocumentProcessingJob,
  getDocumentProcessingPage,
  getOcrServiceHealth,
  retryDocumentProcessingJob
} from "../controllers/documentProcessing.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();
router.use(protect);
router.get("/jobs/:jobId", getDocumentProcessingJob);
router.post("/jobs/:jobId/retry", retryDocumentProcessingJob);
router.get("/results/:resultId/pages/:pageNumber", getDocumentProcessingPage);
router.get("/health", authorize(ROLES.ADMIN), getOcrServiceHealth);
export default router;
