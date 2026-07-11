import { env } from "../../config/env.js";
import { routeDocument } from "./documentRouter.service.js";

export const prepareDocumentProcessing = (documentMetadata) => ({
  processingVersion: documentMetadata?.processingVersion || env.documents.processingVersion,
  processingStatus: documentMetadata?.processingStatus || "uploaded",
  route: routeDocument(documentMetadata)
});
