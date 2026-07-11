import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, USER_STATUSES } from "../models/User.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertDatabaseReady } from "../utils/databaseReady.js";

export const protect = asyncHandler(async (req, res, next) => {
  assertDatabaseReady();

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;
  const token = req.cookies?.accessToken || bearerToken;

  if (!token) {
    throw new ApiError(401, "Authentication token is required");
  }

  let decoded;

  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, "Invalid or expired authentication token");
  }

  const user = await User.findById(decoded.id);

  if (!user || user.status !== USER_STATUSES.ACTIVE) {
    throw new ApiError(401, "User is not authorized");
  }

  req.user = user;
  next();
});
