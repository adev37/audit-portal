import { Router } from "express";
import { getRulesAndDocuments } from "../controllers/lookup.controller.js";
import { protect } from "../middleware/auth.middleware.js";

const router = Router();

router.use(protect);

router.get("/rules-documents", getRulesAndDocuments);

export default router;
