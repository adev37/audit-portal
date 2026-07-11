import mongoose from "mongoose";
import { ApiError } from "./apiError.js";

export const assertDatabaseReady = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "Database is not connected. Start MongoDB and restart the backend.");
  }
};
