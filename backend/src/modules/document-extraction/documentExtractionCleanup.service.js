import { DocumentClassification } from "../../models/DocumentClassification.js";
import { DocumentExtractionFieldCorrection } from "../../models/DocumentExtractionFieldCorrection.js";
import { DocumentExtractionJob } from "../../models/DocumentExtractionJob.js";
import { DocumentExtractionResult } from "../../models/DocumentExtractionResult.js";

export const deleteDocumentExtractionRecords = async ({ documentModel, documentId }) => {
  const results = await DocumentExtractionResult.find({ documentModel, documentId }).select("_id").lean();
  await Promise.all([
    DocumentExtractionFieldCorrection.deleteMany({ extractionResultId: { $in: results.map((result) => result._id) } }),
    DocumentExtractionResult.deleteMany({ documentModel, documentId }),
    DocumentClassification.deleteMany({ documentModel, documentId }),
    DocumentExtractionJob.deleteMany({ documentModel, documentId })
  ]);
};

export const deleteAuditExtractionRecords = async ({ auditId }) => {
  const results = await DocumentExtractionResult.find({ auditId }).select("_id").lean();
  await Promise.all([
    DocumentExtractionFieldCorrection.deleteMany({ extractionResultId: { $in: results.map((result) => result._id) } }),
    DocumentExtractionResult.deleteMany({ auditId }),
    DocumentClassification.deleteMany({ auditId }),
    DocumentExtractionJob.deleteMany({ auditId })
  ]);
};

export const purgeExpiredRawExtractionResponses = () => DocumentExtractionResult.updateMany(
  { rawResponseExpiresAt: { $lte: new Date() } },
  { $set: { rawResponsePreview: "", rawResponseExpiresAt: null } }
);
