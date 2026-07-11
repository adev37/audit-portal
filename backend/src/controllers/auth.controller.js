import { User } from "../models/User.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertDatabaseReady } from "../utils/databaseReady.js";
import { signToken } from "../services/token.service.js";
import { env } from "../config/env.js";

const userPayload = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status
});

const cookieOptions = {
  httpOnly: true,
  secure: env.cookies.secure,
  sameSite: env.cookies.sameSite,
  maxAge: env.cookies.maxAgeMs,
  ...(env.cookies.domain ? { domain: env.cookies.domain } : {})
};

export const login = asyncHandler(async (req, res) => {
  assertDatabaseReady();

  const { email, password } = req.body;

  if (!email || !password) {
    throw new ApiError(400, "Email and password are required");
  }

  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.comparePassword(password))) {
    throw new ApiError(401, "Invalid email or password");
  }

  if (user.status !== "Active") {
    throw new ApiError(403, "User account is inactive");
  }

  const token = signToken(user);

  res.cookie("accessToken", token, cookieOptions);
  res.json({
    success: true,
    user: userPayload(user)
  });
});

export const getProfile = asyncHandler(async (req, res) => {
  assertDatabaseReady();

  res.json({
    success: true,
    user: userPayload(req.user)
  });
});

export const logout = asyncHandler(async (req, res) => {
  res.clearCookie("accessToken", {
    httpOnly: true,
    secure: env.cookies.secure,
    sameSite: env.cookies.sameSite,
    ...(env.cookies.domain ? { domain: env.cookies.domain } : {})
  });

  res.json({
    success: true,
    message: "Logged out successfully"
  });
});
