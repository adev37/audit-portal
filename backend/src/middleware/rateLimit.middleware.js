import { ApiError } from "../utils/apiError.js";

export const createRateLimit = ({ windowMs = 60_000, max = 10, keyPrefix = "rate" } = {}) => {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const userKey = req.user?._id ? String(req.user._id) : req.ip;
    const key = `${keyPrefix}:${userKey}`;
    const entry = hits.get(key) || { count: 0, resetAt: now + windowMs };

    if (entry.resetAt <= now) {
      entry.count = 0;
      entry.resetAt = now + windowMs;
    }

    entry.count += 1;
    hits.set(key, entry);

    if (entry.count > max) {
      next(new ApiError(429, "Too many provider test requests. Try again shortly."));
      return;
    }

    next();
  };
};
