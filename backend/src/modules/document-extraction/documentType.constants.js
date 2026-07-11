export const FINANCIAL_DOCUMENT_TYPES = [
  "general_invoice", "gst_invoice", "retail_receipt", "hotel_invoice", "restaurant_receipt", "taxi_receipt", "fuel_receipt", "toll_receipt", "parking_receipt", "travel_ticket", "expense_statement", "bank_statement", "payment_proof", "purchase_order", "delivery_note", "credit_note", "debit_note", "salary_document", "advance_settlement", "vendor_statement", "other_financial_document"
];

export const LEGAL_DOCUMENT_TYPES = [
  "contract", "agreement", "purchase_contract", "employment_contract", "lease_agreement", "vendor_agreement", "license", "registration_certificate", "legal_notice", "court_order", "compliance_certificate", "insurance_policy", "board_resolution", "statutory_filing", "privacy_policy", "company_policy", "other_legal_document"
];

export const DOCUMENT_FAMILIES = ["financial", "legal", "policy_document", "identity_document", "correspondence", "unknown"];
export const ALL_DOCUMENT_TYPES = [...FINANCIAL_DOCUMENT_TYPES, ...LEGAL_DOCUMENT_TYPES, "unknown"];
