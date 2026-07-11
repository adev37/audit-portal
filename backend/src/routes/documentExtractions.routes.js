import { Router } from "express";
import { correctExtractionField, getExtractionResult, verifyExtractionResult } from "../controllers/documentExtraction.controller.js";
import { protect } from "../middleware/auth.middleware.js";
const router = Router(); router.use(protect);
router.get("/:resultId", getExtractionResult);
router.patch("/:resultId/fields", correctExtractionField);
router.post("/:resultId/verify", verifyExtractionResult);
export default router;
