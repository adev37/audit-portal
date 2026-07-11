import { Router } from "express";
import { listAiJobWorkflows } from "../controllers/aiJob.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect);
router.get("/workflows", authorize(ROLES.ADMIN, ROLES.AUDITOR), listAiJobWorkflows);

export default router;
