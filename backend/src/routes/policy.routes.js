import { Router } from "express";
import {
  createPolicy,
  deletePolicy,
  getPolicy,
  listPolicies,
  updatePolicy
} from "../controllers/policy.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect);

router.get("/", listPolicies);
router.get("/:id", getPolicy);
router.post("/", authorize(ROLES.ADMIN), createPolicy);
router.put("/:id", authorize(ROLES.ADMIN), updatePolicy);
router.delete("/:id", authorize(ROLES.ADMIN), deletePolicy);

export default router;
