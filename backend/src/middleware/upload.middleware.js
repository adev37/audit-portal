import path from "path";
import multer from "multer";
import { env } from "../config/env.js";
import { ApiError } from "../utils/apiError.js";

const allowedExtensions = new Set(env.documents.allowedTypes.map((value) => `.${value}`));

export const allowedUploadExtensions = [...allowedExtensions].map((extension) => extension.slice(1));

const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname || "").toLowerCase();

  if (allowedExtensions.has(extension)) {
    cb(null, true);
    return;
  }

  cb(
    new ApiError(
      400,
      `Unsupported file type for ${file.originalname || "uploaded file"}: ${extension || "no extension"} is not allowed. Allowed file types: ${allowedUploadExtensions.join(", ")}.`
    )
  );
};

// Buffers remain transient until the shared ingestion service verifies their
// signatures and chooses a generated private storage key.
export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: env.documents.maxUploadSizeBytes }
});
