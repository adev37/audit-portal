import { createExtractionSchema, buildExtractionJsonSchema } from "./common.schema.js";
import { genericReceiptDefinition } from "./genericReceipt.schema.js";
import { invoiceDefinition } from "./invoice.schema.js";
import { hotelInvoiceDefinition } from "./hotelInvoice.schema.js";
import { travelReceiptDefinition } from "./travelReceipt.schema.js";
import { bankStatementDefinition } from "./bankStatement.schema.js";
import { contractDefinition } from "./contract.schema.js";
import { legalNoticeDefinition } from "./legalNotice.schema.js";
import { policyDocumentDefinition } from "./policyDocument.schema.js";
import { unknownDocumentDefinition } from "./unknownDocument.schema.js";

const definitions = [genericReceiptDefinition, invoiceDefinition, hotelInvoiceDefinition, travelReceiptDefinition, bankStatementDefinition, contractDefinition, legalNoticeDefinition, policyDocumentDefinition, unknownDocumentDefinition];
const bySchema = new Map(definitions.map((definition) => [definition.schemaType, { ...definition, schema: createExtractionSchema(definition), jsonSchema: buildExtractionJsonSchema(definition) }]));

const typeToSchema = {
  retail_receipt: "generic_receipt", restaurant_receipt: "generic_receipt", expense_statement: "generic_receipt", payment_proof: "generic_receipt",
  general_invoice: "invoice", gst_invoice: "invoice", purchase_order: "invoice", delivery_note: "invoice", credit_note: "invoice", debit_note: "invoice", vendor_statement: "invoice",
  hotel_invoice: "hotel_invoice",
  taxi_receipt: "travel_receipt", fuel_receipt: "travel_receipt", toll_receipt: "travel_receipt", parking_receipt: "travel_receipt", travel_ticket: "travel_receipt",
  bank_statement: "bank_statement",
  contract: "contract", agreement: "contract", purchase_contract: "contract", employment_contract: "contract", lease_agreement: "contract", vendor_agreement: "contract",
  legal_notice: "legal_notice", court_order: "legal_notice",
  company_policy: "policy_document", privacy_policy: "policy_document", insurance_policy: "policy_document",
  unknown: "unknown_document", other_financial_document: "unknown_document", other_legal_document: "unknown_document"
};

export const schemaForDocumentType = (documentType) => bySchema.get(typeToSchema[documentType] || "unknown_document");
export const schemaDefinition = (schemaType) => bySchema.get(schemaType) || null;
export const extractionSchemaTypes = [...bySchema.keys()];
