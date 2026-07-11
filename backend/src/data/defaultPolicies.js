export const defaultFinancialPolicies = [
  {
    policyName: "DA amount allowed",
    auditCategory: "Financial",
    ruleType: "Daily Allowance",
    conditions: { mode: "DA", period: "per day" },
    limits: { amount: 200, currency: "INR" },
    isActive: true
  },
  {
    policyName: "FA amount allowed",
    auditCategory: "Financial",
    ruleType: "Food Allowance",
    conditions: { mode: "FA", period: "per day" },
    limits: { amount: 400, currency: "INR" },
    isActive: true
  },
  {
    policyName: "Fuel mileage",
    auditCategory: "Financial",
    ruleType: "Fuel",
    conditions: { unit: "km/litre" },
    limits: { mileage: 15 },
    isActive: true
  },
  {
    policyName: "Fuel rate",
    auditCategory: "Financial",
    ruleType: "Fuel",
    conditions: { unit: "per litre" },
    limits: { amount: 102, currency: "INR" },
    isActive: true
  },
  {
    policyName: "Hotel max amount per night",
    auditCategory: "Financial",
    ruleType: "Hotel",
    conditions: { period: "per night" },
    limits: { amount: 3000, currency: "INR" },
    isActive: true
  },
  {
    policyName: "Toll must match FASTag statement",
    auditCategory: "Financial",
    ruleType: "Toll",
    conditions: { source: "FASTag Statement", matchRequired: true },
    limits: {},
    isActive: true
  },
  {
    policyName: "GST required for invoices above 5000",
    auditCategory: "Financial",
    ruleType: "Invoice",
    conditions: { amountGreaterThan: 5000, gstRequired: true },
    limits: { threshold: 5000, currency: "INR" },
    isActive: true
  },
  {
    policyName: "Duplicate invoice number not allowed",
    auditCategory: "Financial",
    ruleType: "Invoice",
    conditions: { uniqueField: "invoiceNumber", duplicateAllowed: false },
    limits: {},
    isActive: true
  },
  {
    policyName: "Supporting document required for every claim",
    auditCategory: "Financial",
    ruleType: "Documentation",
    conditions: { requiredFor: "every claim" },
    limits: { minimumDocuments: 1 },
    isActive: true
  },
  {
    policyName: "Total claimed amount must match statement total",
    auditCategory: "Financial",
    ruleType: "Reconciliation",
    conditions: { compare: ["totalClaimedAmount", "statementTotal"] },
    limits: { tolerance: 0, currency: "INR" },
    isActive: true
  }
];

export const defaultLegalPolicies = [
  {
    policyName: "Contract expiry alert before 30 days",
    auditCategory: "Legal",
    ruleType: "Contract",
    conditions: { dateField: "expiryDate", alertBeforeDays: 30 },
    limits: { days: 30 },
    isActive: true
  },
  {
    policyName: "License expiry alert before 30 days",
    auditCategory: "Legal",
    ruleType: "License",
    conditions: { dateField: "expiryDate", alertBeforeDays: 30 },
    limits: { days: 30 },
    isActive: true
  },
  {
    policyName: "Signature mandatory",
    auditCategory: "Legal",
    ruleType: "Contract Execution",
    conditions: { field: "signatureFound", requiredValue: "Yes" },
    limits: {},
    isActive: true
  },
  {
    policyName: "Stamp mandatory where applicable",
    auditCategory: "Legal",
    ruleType: "Contract Execution",
    conditions: { field: "stampFound", requiredValue: "Yes" },
    limits: {},
    isActive: true
  },
  {
    policyName: "Penalty clause mandatory",
    auditCategory: "Legal",
    ruleType: "Clause Review",
    conditions: { field: "penaltyClausePresent", requiredValue: "Yes" },
    limits: {},
    isActive: true
  },
  {
    policyName: "Termination clause mandatory",
    auditCategory: "Legal",
    ruleType: "Clause Review",
    conditions: { field: "terminationClausePresent", requiredValue: "Yes" },
    limits: {},
    isActive: true
  },
  {
    policyName: "Data privacy clause mandatory",
    auditCategory: "Legal",
    ruleType: "Clause Review",
    conditions: { field: "dataPrivacyClausePresent", requiredValue: "Yes" },
    limits: {},
    isActive: true
  },
  {
    policyName: "Compliance due date should not be missed",
    auditCategory: "Legal",
    ruleType: "Compliance",
    conditions: { compare: ["completionDate", "dueDate"] },
    limits: {},
    isActive: true
  },
  {
    policyName: "Legal notice should have status",
    auditCategory: "Legal",
    ruleType: "Legal Notice",
    conditions: { field: "currentStatus", required: true },
    limits: {},
    isActive: true
  },
  {
    policyName: "Court case should have next hearing date",
    auditCategory: "Legal",
    ruleType: "Litigation",
    conditions: { field: "nextHearingDate", required: true },
    limits: {},
    isActive: true
  }
];
