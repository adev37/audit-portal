import { Router } from "express";
import {
  createAIProvider,
  createPromptTemplate,
  deleteAIProvider,
  listAIProviders,
  listPromptTemplates,
  testAIProvider,
  toggleAIProvider,
  updateAIProvider,
  updatePromptTemplate
} from "../controllers/aiConfig.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { createRateLimit } from "../middleware/rateLimit.middleware.js";
import { authorize } from "../middleware/role.middleware.js";
import { ROLES } from "../models/User.js";

const router = Router();
const providerTestRateLimit = createRateLimit({ windowMs: 60_000, max: 10, keyPrefix: "provider-test" });

router.use(protect);
router.use(authorize(ROLES.ADMIN));

router.route("/providers").get(listAIProviders).post(createAIProvider);
router.route("/providers/:id").put(updateAIProvider).delete(deleteAIProvider);
router.patch("/providers/:id/active", toggleAIProvider);
router.post("/providers/:id/test", providerTestRateLimit, testAIProvider);

router.route("/prompt-templates").get(listPromptTemplates).post(createPromptTemplate);
router.put("/prompt-templates/:id", updatePromptTemplate);

export default router;
