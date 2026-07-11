import { Router } from "express";
import { correctExtractionField, getExtractionJob, getExtractionResult, listExtractionCorrections, retryDocumentExtractionJob } from "../controllers/documentExtraction.controller.js";
import { protect } from "../middleware/auth.middleware.js";
const router = Router(); router.use(protect);
router.get("/jobs/:jobId", getExtractionJob);
router.post("/jobs/:jobId/retry", retryDocumentExtractionJob);
router.get("/results/:resultId", getExtractionResult);
router.get("/results/:resultId/corrections", listExtractionCorrections);
router.post("/results/:resultId/corrections", correctExtractionField);
export default router;

