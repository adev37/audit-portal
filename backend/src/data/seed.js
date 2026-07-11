import { Counter } from "../models/Counter.js";
import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { Policy } from "../models/Policy.js";
import { PromptTemplate } from "../models/PromptTemplate.js";
import { ROLES, User, USER_STATUSES } from "../models/User.js";
import { env } from "../config/env.js";
import { defaultFinancialPolicies, defaultLegalPolicies } from "./defaultPolicies.js";

const developmentSeedUsers = () => {
  if (!env.seed.createUsers) return [];

  return [
    {
      name: env.seed.users.admin.name,
      email: env.seed.users.admin.email,
      password: env.seed.users.admin.password,
      role: ROLES.ADMIN,
      status: USER_STATUSES.ACTIVE
    },
    {
      name: env.seed.users.auditor.name,
      email: env.seed.users.auditor.email,
      password: env.seed.users.auditor.password,
      role: ROLES.AUDITOR,
      status: USER_STATUSES.ACTIVE
    },
    {
      name: env.seed.users.dataEntry.name,
      email: env.seed.users.dataEntry.email,
      password: env.seed.users.dataEntry.password,
      role: ROLES.DATA_ENTRY,
      status: USER_STATUSES.ACTIVE
    }
  ];
};

const seedDevelopmentUser = async (user) => {
  const existingUser = await User.findOne({ email: user.email }).select("+password");

  if (!existingUser) {
    return User.create(user);
  }

  existingUser.name = user.name;
  existingUser.password = user.password;
  existingUser.role = user.role;
  existingUser.status = user.status;
  return existingUser.save();
};

const defaultPromptTemplates = [
  {
    name: "Financial OCR Cleanup",
    auditCategory: "Financial",
    templateType: "OCR",
    promptText: "Normalize OCR text from financial evidence. Preserve invoice numbers, dates, GSTIN, amounts, and vendor names.",
    isActive: true
  },
  {
    name: "Financial Extraction Baseline",
    auditCategory: "Financial",
    templateType: "Financial Extraction",
    promptText: "Extract expense statement, hotel, fuel, toll, and invoice rows from OCR text into the configured financial JSON schema.",
    isActive: true
  },
  {
    name: "Legal Extraction Baseline",
    auditCategory: "Legal",
    templateType: "Legal Extraction",
    promptText: "Extract contract details, clause review, license details, compliance details, and litigation notice data into the legal JSON schema.",
    isActive: true
  },
  {
    name: "Financial Rule Explanation",
    auditCategory: "Financial",
    templateType: "Financial Rule Explanation",
    promptText: "Explain financial rule findings with expected values, actual values, objection amount, recovery suggestion, and auditor-ready reasoning.",
    isActive: true
  },
  {
    name: "Legal Rule Explanation",
    auditCategory: "Legal",
    templateType: "Legal Rule Explanation",
    promptText: "Explain legal rule findings with clause or document source, expected compliance state, actual value, severity, and recommended next action.",
    isActive: true
  },
  {
    name: "Audit Report Summary",
    auditCategory: "Financial",
    templateType: "Report Recommendation",
    promptText: "Draft a concise audit summary using findings, risk score, objectionable amount, and reviewer recommendations.",
    isActive: true
  },
  {
    name: "Legal Report Summary",
    auditCategory: "Legal",
    templateType: "Report Recommendation",
    promptText: "Draft a concise legal audit summary using missing clauses, expiring licenses, compliance findings, and recommendations.",
    isActive: true
  }
];

const sampleFinancialAudit = {
  auditId: "FIN-000001",
  companyName: "Acme Manufacturing Pvt Ltd",
  branch: "Mumbai West",
  employeeName: "Rohan Sharma",
  department: "Sales",
  claimMonth: "2026-06",
  auditType: "Travel Audit",
  remarks: "Seed financial audit with travel, hotel, fuel, toll, and invoice samples.",
  status: "Rules Compared",
  totalClaimedAmount: 18850,
  totalVerifiedAmount: 13200,
  totalObjectionableAmount: 5650,
  riskScore: 64,
  finalStatus: "Objection Found",
  extractedData: {
    expenseStatementEntries: [
      {
        date: "2026-06-12",
        day: "Friday",
        station: "Pune",
        description: "Client visit allowance",
        mode: "DA",
        claimedAmount: "650",
        remarks: "Above DA limit"
      }
    ],
    hotelDetails: [
      {
        hotelName: "Western Inn",
        invoiceNumber: "HOT-8891",
        checkInDate: "2026-06-11",
        checkOutDate: "2026-06-13",
        numberOfNights: "2",
        claimedAmount: "7800",
        verifiedAmount: "6000",
        gstNumber: "27ABCDE1234F1Z5"
      }
    ],
    fuelDetails: [
      {
        billDate: "2026-06-12",
        fuelQuantity: "30",
        fuelRate: "118",
        claimedAmount: "3540",
        distanceKm: "330",
        mileage: "11"
      }
    ],
    tollDetails: [
      {
        tollDate: "2026-06-12",
        plazaName: "Khalapur Toll Plaza",
        claimedAmount: "860",
        verifiedAmount: "650"
      }
    ],
    invoiceDetails: [
      {
        vendorName: "City Office Supplies",
        invoiceNumber: "INV-4450",
        invoiceDate: "2026-06-15",
        gstin: "",
        claimedAmount: "6000",
        verifiedAmount: "5200"
      }
    ]
  }
};

const sampleLegalAudit = {
  auditId: "LEG-000001",
  companyName: "Acme Manufacturing Pvt Ltd",
  branch: "Bengaluru",
  department: "Legal",
  legalAuditType: "Contract Audit",
  responsiblePerson: "Meera Iyer",
  period: "Q2 FY 2026-27",
  remarks: "Seed legal audit with contract execution and compliance examples.",
  status: "Rules Compared",
  riskScore: 58,
  finalStatus: "Objection Found",
  extractedData: {
    contractDetails: [
      {
        partyNames: "Acme Manufacturing Pvt Ltd / Northstar Logistics",
        contractDate: "2026-04-01",
        expiryDate: "2026-08-01",
        renewalDate: "2026-07-15",
        contractAmount: "1200000",
        jurisdiction: "Karnataka",
        signatureFound: "Yes",
        stampFound: "No"
      }
    ],
    clauseReview: [
      {
        penaltyClausePresent: "No",
        terminationClausePresent: "Yes",
        confidentialityClausePresent: "Yes",
        dataPrivacyClausePresent: "No",
        disputeResolutionClausePresent: "Yes"
      }
    ],
    licenseDetails: [
      {
        licenseNumber: "LIC-BLR-8891",
        issueDate: "2025-08-01",
        expiryDate: "2026-07-25",
        issuingAuthority: "State Transport Authority",
        renewalRequired: "Yes"
      }
    ],
    complianceDetails: [
      {
        complianceName: "Vendor KYC Renewal",
        dueDate: "2026-06-30",
        completionDate: "",
        proofAvailable: "No",
        status: "Pending"
      }
    ],
    litigationNotice: [
      {
        caseNumber: "CASE-2026-114",
        courtName: "City Civil Court",
        noticeDate: "2026-06-10",
        nextHearingDate: "",
        lawyerName: "A. Menon",
        currentStatus: "Response drafted"
      }
    ]
  }
};

const sampleFinancialFindings = [
  {
    auditId: sampleFinancialAudit.auditId,
    findingType: "DA amount mismatch",
    category: "Expense Statement",
    claimedValue: 650,
    verifiedValue: 200,
    difference: 450,
    reason: "Client visit allowance exceeds DA policy limit of INR 200 per day.",
    riskLevel: "Low",
    recommendation: "Restrict DA claim to the active financial policy limit.",
    status: "Generated"
  },
  {
    auditId: sampleFinancialAudit.auditId,
    findingType: "Hotel limit exceeded",
    category: "Hotel",
    claimedValue: 7800,
    verifiedValue: 6000,
    difference: 1800,
    reason: "Hotel claim exceeds the per-night policy allowance.",
    riskLevel: "Medium",
    recommendation: "Cap hotel reimbursement to policy limit and retain reviewer note.",
    status: "Generated"
  },
  {
    auditId: sampleFinancialAudit.auditId,
    findingType: "GST missing",
    category: "Invoice",
    claimedValue: 6000,
    verifiedValue: 0,
    difference: 6000,
    reason: "Invoice exceeds GST threshold but GSTIN is missing.",
    riskLevel: "High",
    recommendation: "Request GST-compliant invoice before report generation.",
    status: "Generated"
  }
];

const sampleLegalFindings = [
  {
    auditId: sampleLegalAudit.auditId,
    issueType: "Stamp mandatory where applicable",
    documentName: "Northstar Logistics contract",
    extractedValue: "No",
    expectedValue: "Yes",
    reason: "Contract does not have stamp evidence.",
    riskLevel: "Medium",
    recommendation: "Verify stamp applicability and obtain stamped copy where required.",
    status: "Generated"
  },
  {
    auditId: sampleLegalAudit.auditId,
    issueType: "Data privacy clause mandatory",
    documentName: "Clause review row 1",
    extractedValue: "No",
    expectedValue: "Yes",
    reason: "Data privacy clause is not present.",
    riskLevel: "High",
    recommendation: "Add or review data privacy clause before legal clearance.",
    status: "Generated"
  },
  {
    auditId: sampleLegalAudit.auditId,
    issueType: "Court case should have next hearing date",
    documentName: "CASE-2026-114",
    extractedValue: "",
    expectedValue: "Next hearing date available",
    reason: "Case does not have next hearing date.",
    riskLevel: "High",
    recommendation: "Record next hearing date and responsible counsel.",
    status: "Generated"
  }
];

const auditSequenceNumber = (auditId, prefix) => {
  const match = String(auditId || "").match(new RegExp(`^${prefix}-(\\d+)$`));
  return match ? Number(match[1]) : 0;
};

const maxAuditSequence = async (Model, prefix) => {
  const audits = await Model.find({ auditId: new RegExp(`^${prefix}-\\d+$`) }).select("auditId").lean();
  return audits.reduce((max, audit) => Math.max(max, auditSequenceNumber(audit.auditId, prefix)), 1);
};

export const seedDemoData = async () => {
  const seededUsers = {};

  for (const user of developmentSeedUsers()) {
    seededUsers[user.email] = await seedDevelopmentUser(user);
  }

  const seededAdmin =
    seededUsers[env.seed.users.admin.email] || (await User.findOne({ role: ROLES.ADMIN }).sort({ createdAt: 1 }));
  const seededAuditor =
    seededUsers[env.seed.users.auditor.email] || (await User.findOne({ role: ROLES.AUDITOR }).sort({ createdAt: 1 }));

  for (const policy of [...defaultFinancialPolicies, ...defaultLegalPolicies]) {
    await Policy.updateOne(
      { policyName: policy.policyName, auditCategory: policy.auditCategory },
      { $setOnInsert: { ...policy, createdBy: seededAdmin?._id } },
      { upsert: true }
    );
  }

  for (const template of defaultPromptTemplates) {
    await PromptTemplate.updateOne(
      { name: template.name, auditCategory: template.auditCategory, templateType: template.templateType },
      { $setOnInsert: { ...template, createdBy: seededAdmin?._id, updatedBy: seededAdmin?._id } },
      { upsert: true }
    );
  }

  if (!seededAuditor) {
    console.warn("Development seed skipped sample audits because no auditor user exists.");
    return;
  }

  await FinancialAudit.updateOne(
    { auditId: sampleFinancialAudit.auditId },
    { $setOnInsert: { ...sampleFinancialAudit, createdBy: seededAuditor._id } },
    { upsert: true }
  );

  await LegalAudit.updateOne(
    { auditId: sampleLegalAudit.auditId },
    { $setOnInsert: { ...sampleLegalAudit, createdBy: seededAuditor._id } },
    { upsert: true }
  );

  const [financialCounterValue, legalCounterValue] = await Promise.all([
    maxAuditSequence(FinancialAudit, "FIN"),
    maxAuditSequence(LegalAudit, "LEG")
  ]);

  await Counter.updateOne(
    { key: "financialAudit" },
    { $max: { value: financialCounterValue } },
    { upsert: true }
  );

  await Counter.updateOne(
    { key: "legalAudit" },
    { $max: { value: legalCounterValue } },
    { upsert: true }
  );

  for (const finding of sampleFinancialFindings) {
    await FinancialFinding.updateOne(
      { auditId: finding.auditId, findingType: finding.findingType, category: finding.category },
      { $setOnInsert: finding },
      { upsert: true }
    );
  }

  for (const finding of sampleLegalFindings) {
    await LegalFinding.updateOne(
      { auditId: finding.auditId, issueType: finding.issueType, documentName: finding.documentName },
      { $setOnInsert: finding },
      { upsert: true }
    );
  }

  console.warn("Development seed does not create AI providers or store provider API keys.");
};
