import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error.middleware.js";
import { requestId } from "./middleware/requestId.middleware.js";
import aiJobRoutes from "./routes/aiJob.routes.js";
import aiConfigRoutes from "./routes/aiConfig.routes.js";
import auditRoutes from "./routes/audit.routes.js";
import authRoutes from "./routes/auth.routes.js";
import documentRoutes from "./routes/document.routes.js";
import documentProcessingRoutes from "./routes/documentProcessing.routes.js";
import documentExtractionRoutes from "./routes/documentExtraction.routes.js";
import documentExtractionsRoutes from "./routes/documentExtractions.routes.js";
import financialAuditRoutes from "./routes/financialAudit.routes.js";
import legalAuditRoutes from "./routes/legalAudit.routes.js";
import lookupRoutes from "./routes/lookup.routes.js";
import policyRoutes from "./routes/policy.routes.js";
import userRoutes from "./routes/user.routes.js";

export const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
  })
);
app.use(cors({ origin: env.frontendOrigin, credentials: true }));
app.use(requestId);
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(env.nodeEnv === "production" ? "combined" : "dev"));

app.get("/api/health", (req, res) => {
  const databaseStates = ["disconnected", "connected", "connecting", "disconnecting"];

  res.json({
    success: true,
    name: "AI Audit Report Generator API",
    status: "ok",
    database: databaseStates[mongoose.connection.readyState] || "unknown"
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/ai-config", aiConfigRoutes);
app.use("/api/ai-jobs", aiJobRoutes);
app.use("/api/audits", auditRoutes);
app.use("/api/financial-audits", financialAuditRoutes);
app.use("/api/legal-audits", legalAuditRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/document-processing", documentProcessingRoutes);
app.use("/api/document-extraction", documentExtractionRoutes);
app.use("/api/document-extractions", documentExtractionsRoutes);
app.use("/api/lookups", lookupRoutes);
app.use("/api/policies", policyRoutes);
app.use("/api/users", userRoutes);

app.use(notFound);
app.use(errorHandler);
