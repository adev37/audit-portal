import { FinancialAudit } from "../../models/FinancialAudit.js";
import { LegalAudit } from "../../models/LegalAudit.js";

const value = (field) => field?.normalizedValue ?? field?.value ?? "";
const metadata = (result, document) => ({ sourceDocumentId: String(document._id), extractionResultId: String(result._id), sourceType: result.extractionMethod, confidence: result.confidenceSummary?.overall ?? null });

const rowsForResult = ({ result, document, classification }) => {
  const common = result.commonFields || {};
  const specialized = result.specializedFields || {};
  const meta = metadata(result, document);
  if (result.documentModel === "FinancialDocument") {
    const type = classification?.documentType || result.schemaType;
    const total = value(common.totalAmount);
    if (result.schemaType === "hotel_invoice") return { hotelDetails: [{ hotelName: value(specialized.hotelName) || value(common.vendorName), invoiceNumber: value(common.documentNumber), checkInDate: value(specialized.checkIn), checkOutDate: value(specialized.checkOut), numberOfNights: value(specialized.numberOfNights), claimedAmount: total, verifiedAmount: total, gstNumber: value(common.taxIdentifiers), ...meta }] };
    if (type === "fuel_receipt") return { fuelDetails: [{ billDate: value(common.documentDate), fuelQuantity: value(specialized.quantityLitres), fuelRate: value(specialized.ratePerLitre), claimedAmount: total, distanceKm: value(specialized.distance), mileage: "", ...meta }] };
    if (type === "toll_receipt") return { tollDetails: [{ tollDate: value(common.documentDate) || value(specialized.tripDateTime), plazaName: value(common.vendorName) || value(specialized.pickup), claimedAmount: total, verifiedAmount: total, ...meta }] };
    if (["invoice", "general_invoice", "gst_invoice"].includes(result.schemaType) || result.schemaType === "invoice") return { invoiceDetails: [{ vendorName: value(common.vendorName) || value(common.issuerName), invoiceNumber: value(common.documentNumber), invoiceDate: value(common.documentDate), gstin: value(specialized.gstin) || value(common.taxIdentifiers), claimedAmount: total, verifiedAmount: total, ...meta }] };
    return { expenseStatementEntries: [{ date: value(common.documentDate), day: "", station: value(common.location), description: value(common.description) || value(common.documentTitle), mode: type, claimedAmount: total, remarks: "Derived from Extraction V2; use the dynamic result as source of truth.", ...meta }] };
  }
  if (result.documentModel === "LegalDocument") {
    if (result.schemaType === "legal_notice") return { litigationNotice: [{ caseNumber: value(common.documentNumber), courtName: value(common.issuerName), noticeDate: value(specialized.noticeDate) || value(common.documentDate), nextHearingDate: value(specialized.hearingDate), lawyerName: "", currentStatus: "Derived from Extraction V2", ...meta }] };
    return { contractDetails: [{ partyNames: (result.parties || []).map((row) => value(row.field)).filter(Boolean).join(", "), contractDate: value(specialized.agreementDate) || value(common.documentDate), expiryDate: value(specialized.expiryDate), renewalDate: "", contractAmount: value(common.totalAmount), jurisdiction: value(specialized.jurisdiction), signatureFound: value(specialized.signatures), stampFound: value(specialized.stampStatus), ...meta }] };
  }
  return {};
};

export const updateLegacyAuditSummary = async ({ result, document, classification }) => {
  const AuditModel = result.documentModel === "FinancialDocument" ? FinancialAudit : result.documentModel === "LegalDocument" ? LegalAudit : null;
  if (!AuditModel || !document.auditId) return;
  const audit = await AuditModel.findOne({ auditId: document.auditId });
  if (!audit) return;
  const additions = rowsForResult({ result, document, classification });
  const next = { ...(audit.extractedData || {}) };
  for (const [section, rows] of Object.entries(additions)) {
    const retained = (Array.isArray(next[section]) ? next[section] : []).filter((row) => String(row?.sourceDocumentId || "") !== String(document._id));
    next[section] = [...retained, ...rows];
  }
  audit.extractedData = next;
  await audit.save();
};
