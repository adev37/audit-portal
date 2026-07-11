import { env } from "../config/env.js";

export const notFound = (req, res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

export const errorHandler = (error, req, res, next) => {
  const statusCode = error.statusCode || (error.name === "MulterError" ? 400 : 500);
  const isFileSizeError = error.code === "LIMIT_FILE_SIZE";
  const message = isFileSizeError
    ? `File upload failed: each file must be ${env.documents.maxUploadSizeMb}MB or smaller.`
    : statusCode >= 500
      ? "Internal server error"
      : error.message || "Request failed";

  const isDocumentOperation = /\/documents(?:\/|$)/.test(req.originalUrl || "");
  if (statusCode >= 500 || isDocumentOperation || String(error.code || "").startsWith("DOCUMENT_")) {
    const auditDocumentMatch = /^\/api\/(?:financial|legal)-audits\/([^/?]+)\/documents(?:\/([^/?]+))?/.exec(req.originalUrl || "");
    const sharedDocumentMatch = /^\/api\/documents\/([^/?]+)/.exec(req.originalUrl || "");
    console.error(
      JSON.stringify({
        event: "request_error",
        requestId: req.requestId || "",
        userId: req.user?._id ? String(req.user._id) : "",
        auditId: req.params?.auditId || auditDocumentMatch?.[1] || "",
        documentId: req.params?.documentId || auditDocumentMatch?.[2] || sharedDocumentMatch?.[1] || "",
        operation: `${req.method} ${req.route?.path || req.path}`,
        code: error.code || (statusCode === 401 ? "AUTHENTICATION_REQUIRED" : "REQUEST_FAILED")
      })
    );
  }

  res.status(statusCode).json({
    success: false,
    message,
    code: error.code || undefined,
    requestId: req.requestId || undefined,
    ...(statusCode < 500 && error.details ? error.details : {})
  });
};
