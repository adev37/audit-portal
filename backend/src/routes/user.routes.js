import { Router } from "express";
import { createUser, listUsers } from "../controllers/user.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.use(protect, authorize(ROLES.ADMIN));

router.get("/", listUsers);
router.post("/", createUser);

export default router;
