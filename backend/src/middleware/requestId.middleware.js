import crypto from "crypto";

export const requestId = (req, res, next) => {
  const supplied = String(req.get("x-request-id") || "");
  req.requestId = /^[A-Za-z0-9._-]{1,100}$/.test(supplied) ? supplied : crypto.randomUUID();
  res.setHeader("X-Request-ID", req.requestId);
  next();
};
