import { Router } from "express";
import {
  downloadDocumentContent,
  listDocuments,
  previewDocumentContent,
  uploadDocument
} from "../controllers/document.controller.js";
import {
  getDocumentProcessing,
  getDocumentProcessingPages,
  getDocumentProcessingResults,
  startDocumentProcessing
} from "../controllers/documentProcessing.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { classifyDocumentRequest, extractDocumentRequest, getDocumentClassification, getDocumentExtractionState, listDocumentExtractionResults } from "../controllers/documentExtraction.controller.js";
import { upload } from "../middleware/upload.middleware.js";

const router = Router();

router.use(protect);

router.get("/", listDocuments);
router.post("/upload", upload.single("document"), uploadDocument);
router.get("/:documentId/content", previewDocumentContent);
router.get("/:documentId/download", downloadDocumentContent);
router.post("/:documentId/process", startDocumentProcessing);
router.get("/:documentId/processing", getDocumentProcessing);
router.get("/:documentId/processing/results", getDocumentProcessingResults);
router.get("/:documentId/processing/pages", getDocumentProcessingPages);
router.post("/:documentId/classify", classifyDocumentRequest);
router.post("/:documentId/extract", extractDocumentRequest);
router.get("/:documentId/extraction", getDocumentExtractionState);
router.get("/:documentId/extraction/results", listDocumentExtractionResults);
router.get("/:documentId/classification", getDocumentClassification);
router.get("/:documentId/extractions", listDocumentExtractionResults);

export default router;
