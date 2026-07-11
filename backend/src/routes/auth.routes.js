import { Router } from "express";
import { getProfile, login, logout } from "../controllers/auth.controller.js";
import { createUser } from "../controllers/user.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();

router.post("/login", login);
router.post("/logout", protect, logout);
router.post("/register", protect, authorize(ROLES.ADMIN), createUser);
router.get("/me", protect, getProfile);

export default router;
