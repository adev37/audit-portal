import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { env, sanitizeLogMessage } from "./env.js";

let memoryServer;

export const connectDB = async () => {
  mongoose.set("bufferCommands", false);

  try {
    const connection = await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000
    });
    console.log("MongoDB connected.");
    return true;
  } catch (error) {
    if (env.nodeEnv === "production") {
      console.error("MongoDB connection failed:", sanitizeLogMessage(error.message));
      process.exit(1);
    }

    console.warn("MongoDB unavailable. Starting in-memory MongoDB for development.");
    console.warn(`Reason: ${sanitizeLogMessage(error.message)}`);

    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbName: "ai-audit-report-generator"
      }
    });

    const memoryConnection = await mongoose.connect(memoryServer.getUri(), {
      serverSelectionTimeoutMS: 5000
    });

    console.warn("Using in-memory MongoDB. Data resets when the backend stops.");
    console.log("MongoDB connected.");
    return true;
  }
};
