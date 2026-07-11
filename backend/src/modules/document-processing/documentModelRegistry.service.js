import { Document } from "../../models/Document.js";
import { FinancialDocument } from "../../models/FinancialDocument.js";
import { LegalDocument } from "../../models/LegalDocument.js";
import { createDocumentAccessId } from "../../services/documentSerialization.service.js";

const registry = Object.freeze({
  financial: { modelName: "FinancialDocument", Model: FinancialDocument },
  legal: { modelName: "LegalDocument", Model: LegalDocument },
  general: { modelName: "Document", Model: Document }
});

const byModelName = Object.fromEntries(Object.entries(registry).map(([kind, value]) => [value.modelName, { ...value, kind }]));

export const documentRegistryForKind = (kind) => registry[kind] || null;
export const documentRegistryForModel = (modelName) => byModelName[modelName] || null;
export const accessIdForDocumentModel = (modelName, documentId) => {
  const entry = documentRegistryForModel(modelName);
  return entry ? createDocumentAccessId(entry.kind, documentId) : "";
};
