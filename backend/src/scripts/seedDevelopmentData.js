import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { seedDemoData } from "../data/seed.js";

const run = async () => {
  if (env.nodeEnv === "production") {
    throw new Error("Development seed command cannot run with NODE_ENV=production");
  }

  await connectDB();
  await seedDemoData();
  console.log("Development seed completed. No AI provider API keys were seeded.");
};

run()
  .catch((error) => {
    console.error(error.message || "Development seed failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
