import mongoose from "mongoose";
import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { Document } from "../models/Document.js";
import { ROLES } from "../models/User.js";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "../modules/document-processing/documentProcessing.errors.js";

const documentSources = Object.freeze({
  financial: { DocumentModel: FinancialDocument, AuditModel: FinancialAudit },
  legal: { DocumentModel: LegalDocument, AuditModel: LegalAudit },
  general: { DocumentModel: Document, AuditModel: null }
});

const objectIdString = (value) => String(value?._id || value || "");

export const assertAuditAccess = ({ user, audit }) => {
  if (!user) {
    throw new DocumentProcessingError({
      statusCode: 401,
      code: DOCUMENT_ERROR_CODES.FORBIDDEN,
      message: "Authentication is required."
    });
  }

  if (user.role === ROLES.ADMIN) return true;

  if (!audit?.createdBy || objectIdString(audit.createdBy) !== objectIdString(user)) {
    throw new DocumentProcessingError({
      statusCode: 403,
      code: DOCUMENT_ERROR_CODES.FORBIDDEN,
      message: "You do not have permission to access this document."
    });
  }

  return true;
};

export const parseDocumentAccessId = (accessId) => {
  const match = /^(financial|legal|general)_([a-f\d]{24})$/i.exec(String(accessId || ""));
  if (!match || !mongoose.isValidObjectId(match[2])) {
    throw new DocumentProcessingError({
      statusCode: 400,
      code: DOCUMENT_ERROR_CODES.INVALID_ACCESS_ID,
      message: "The document identifier is invalid."
    });
  }

  return { kind: match[1].toLowerCase(), id: match[2] };
};

export const resolveAuthorizedDocument = async ({ accessId, user }) => {
  const { kind, id } = parseDocumentAccessId(accessId);
  const source = documentSources[kind];
  const document = await source.DocumentModel.findById(id);

  if (!document) {
    throw new DocumentProcessingError({
      statusCode: 404,
      code: DOCUMENT_ERROR_CODES.NOT_FOUND,
      message: "Document not found."
    });
  }

  if (kind === "general") {
    if (user.role !== ROLES.ADMIN && objectIdString(document.uploadedBy) !== objectIdString(user)) {
      throw new DocumentProcessingError({
        statusCode: 403,
        code: DOCUMENT_ERROR_CODES.FORBIDDEN,
        message: "You do not have permission to access this document."
      });
    }
    return { kind, document, audit: null };
  }

  const audit = await source.AuditModel.findOne({ auditId: document.auditId });
  if (!audit) {
    throw new DocumentProcessingError({
      statusCode: 404,
      code: DOCUMENT_ERROR_CODES.NOT_FOUND,
      message: "The parent audit was not found."
    });
  }

  assertAuditAccess({ user, audit });
  return { kind, document, audit };
};
