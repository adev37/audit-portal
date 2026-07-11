import mongoose from "mongoose";
import { app } from "./app.js";
import { connectDB } from "./config/db.js";
import { env, startupSummary } from "./config/env.js";
import { startDocumentProcessingWorker, stopDocumentProcessingWorker } from "./modules/document-processing/documentProcessingWorker.service.js";
import { startDocumentExtractionWorker, stopDocumentExtractionWorker } from "./modules/document-extraction/documentExtractionWorker.service.js";

let server;
let shuttingDown = false;

const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  await stopDocumentProcessingWorker();
  await stopDocumentExtractionWorker();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
};

const startServer = async () => {
  await connectDB();
  await startDocumentProcessingWorker();
  await startDocumentExtractionWorker();

  server = app.listen(env.port, () => {
    console.log(`Server running in ${env.nodeEnv} mode on port ${env.port}`);
    console.log("Startup summary:", JSON.stringify(startupSummary()));
  });
};

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => shutdown().finally(() => process.exit(0)));
}

startServer().catch(async (error) => {
  console.error("Server startup failed.");
  await shutdown();
  process.exit(1);
});
