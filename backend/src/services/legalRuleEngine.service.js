import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { Policy } from "../models/Policy.js";
import { defaultLegalPolicies } from "../data/defaultPolicies.js";
import { ApiError } from "../utils/apiError.js";
import { REVIEW_COMPLETE_STATUSES } from "../utils/auditStatus.js";

const normalize = (value) => String(value || "").trim().toLowerCase();

const toDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const daysUntil = (value) => {
  const date = toDate(value);
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);
  return Math.ceil((date - today) / (1000 * 60 * 60 * 24));
};

const getPolicyAuditType = (policy) =>
  policy?.conditions?.auditType ||
  policy?.conditions?.ruleBuilder?.auditType ||
  policy?.limits?.ruleBuilder?.auditType ||
  policy?.ruleType ||
  "";

const comparePolicyMatch = (auditType) => (first, second) => {
  const requestedType = normalize(auditType);
  const firstMatchesType = requestedType && normalize(getPolicyAuditType(first)) === requestedType;
  const secondMatchesType = requestedType && normalize(getPolicyAuditType(second)) === requestedType;
  if (firstMatchesType !== secondMatchesType) return firstMatchesType ? -1 : 1;
  return 0;
};

const getPolicyByName = (policies, names, auditType = "") => {
  const options = Array.isArray(names) ? names : [names];
  const normalizedNames = options.map(normalize);

  return [...policies]
    .sort(comparePolicyMatch(auditType))
    .find((policy) => normalizedNames.includes(normalize(policy.policyName)));
};

const getDefaultPolicyByName = (names) => {
  const options = Array.isArray(names) ? names : [names];
  const normalizedNames = options.map(normalize);
  return defaultLegalPolicies.find((policy) => normalizedNames.includes(normalize(policy.policyName)));
};

const getPolicyLimit = (policies, policyNames, key, fallback, auditType = "") => {
  const policy = getPolicyByName(policies, policyNames, auditType);
  const value = policy?.limits?.[key] ?? policy?.conditions?.[key];
  return value === undefined ? fallback : Number(value);
};

const serializePolicySnapshot = (policy, { ruleCode, fallbackPolicyName, auditType }) => ({
  source: policy?._id ? "Company" : "System Default",
  policyId: policy?._id || null,
  policyName: policy?.policyName || fallbackPolicyName,
  auditCategory: policy?.auditCategory || "Legal",
  auditType,
  ruleType: policy?.ruleType || "",
  conditions: policy?.conditions || {},
  limits: policy?.limits || {},
  isActive: policy?.isActive ?? true,
  ruleCode,
  capturedAt: new Date()
});

const resolvePolicyContext = (policies, { policyNames, ruleCode, auditType }) => {
  const policy = getPolicyByName(policies, policyNames, auditType);
  const defaultPolicy = getDefaultPolicyByName(policyNames);
  const snapshotPolicy = policy || defaultPolicy;
  const fallbackPolicyName = defaultPolicy?.policyName || (Array.isArray(policyNames) ? policyNames[0] : policyNames);

  return {
    policy,
    policyName: snapshotPolicy?.policyName || fallbackPolicyName,
    policySnapshot: serializePolicySnapshot(snapshotPolicy, { ruleCode, fallbackPolicyName, auditType }),
    ruleCode
  };
};

const getSourceRowId = (section, row, index) =>
  String(row?._id || row?.id || row?.rowId || row?.contractId || row?.licenseNumber || row?.caseNumber || `${section}-${index + 1}`);

const buildSourceMetadata = (section, row, index, extra = {}) => ({
  section,
  rowIndex: index,
  rowLabel: row?.partyNames || row?.licenseNumber || row?.complianceName || row?.caseNumber || "",
  ...extra
});

const createFinding = ({
  auditId,
  issueType,
  documentName,
  extractedValue,
  expectedValue,
  reason,
  riskLevel = "Medium",
  recommendation,
  policyContext,
  sourceSection,
  sourceRowId,
  sourceRowIndex,
  sourceMetadata,
  sourceDocumentMetadata,
  recoverySuggested = 0,
  aiExplanation,
  status = "Generated"
}) => ({
  auditId,
  issueType,
  documentName,
  extractedValue: String(extractedValue ?? ""),
  expectedValue: String(expectedValue ?? ""),
  reason,
  riskLevel,
  severity: riskLevel,
  recommendation,
  recoverySuggested,
  aiExplanation: aiExplanation || reason,
  policyId: policyContext?.policy?._id,
  policyName: policyContext?.policyName || "",
  policySnapshot: policyContext?.policySnapshot || {},
  ruleCode: policyContext?.ruleCode || "",
  sourceSection,
  sourceRowId,
  sourceRowIndex,
  sourceMetadata: sourceMetadata || {},
  sourceDocumentMetadata: sourceDocumentMetadata || {},
  generatedAt: new Date(),
  status
});

const calculateRiskScore = (findings) => {
  const score = findings.reduce((total, finding) => {
    if (finding.riskLevel === "Critical") return total + 25;
    if (finding.riskLevel === "High") return total + 18;
    if (finding.riskLevel === "Medium") return total + 10;
    return total + 5;
  }, 0);

  return Math.min(100, score);
};

const calculateFinalStatus = ({ findings, riskScore, documentCount, hasExtractedRows }) => {
  if (documentCount === 0 && !hasExtractedRows) return "Insufficient Documents";
  if (findings.length === 0) return "Clean";
  if (riskScore >= 71) return "High Risk";
  if (findings.some((finding) => normalize(finding.issueType).includes("mandatory"))) {
    return "Objection Found";
  }
  return "Objection Found";
};

const isYes = (value) => normalize(value) === "yes" || value === true;

export const runLegalRuleEngine = async (auditId) => {
  const audit = await LegalAudit.findOne({ auditId });

  if (!audit) {
    throw new ApiError(404, "Legal audit not found");
  }

  if (!audit.reviewCompleted && !REVIEW_COMPLETE_STATUSES.includes(audit.status)) {
    throw new ApiError(400, "Complete and save the review workspace before running the audit");
  }

  const policies = await Policy.find({ auditCategory: "Legal", isActive: true }).lean();
  const data = {
    contractDetails: [],
    clauseReview: [],
    licenseDetails: [],
    complianceDetails: [],
    litigationNotice: [],
    ...(audit.extractedData || {})
  };
  const auditType = audit.legalAuditType || "Legal Audit";
  const policyContextFor = (config) => resolvePolicyContext(policies, { ...config, auditType });

  const contractExpiryPolicyNames = ["Contract expired", "Contract expiry alert before 30 days"];
  const licenseExpiryPolicyNames = ["License expired", "License expiry alert before 30 days"];
  const signaturePolicyNames = ["Missing signature", "Signature mandatory"];
  const stampPolicyNames = ["Missing stamp", "Stamp mandatory where applicable"];
  const penaltyClausePolicyNames = ["Mandatory clause missing", "Penalty clause mandatory"];
  const terminationClausePolicyNames = ["Mandatory clause missing", "Termination clause mandatory"];
  const privacyClausePolicyNames = ["DPDP/privacy clause missing", "Data privacy clause mandatory"];
  const complianceDueDatePolicyNames = ["Compliance due date missed", "Compliance due date should not be missed"];
  const legalNoticeStatusPolicyNames = ["Legal notice should have status"];
  const hearingDatePolicyNames = ["Court case should have next hearing date"];

  const contractAlertDays = getPolicyLimit(policies, contractExpiryPolicyNames, "days", 30, auditType);
  const licenseAlertDays = getPolicyLimit(policies, licenseExpiryPolicyNames, "days", 30, auditType);
  const generatedFindings = [];

  data.contractDetails.forEach((contract, index) => {
    const label = contract.partyNames || `Contract row ${index + 1}`;
    const expiryDays = daysUntil(contract.expiryDate);

    if (expiryDays !== null && expiryDays <= contractAlertDays) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Contract expiry alert",
          documentName: label,
          extractedValue: contract.expiryDate,
          expectedValue: `More than ${contractAlertDays} days remaining`,
          reason: `${label} expires in ${expiryDays} day(s).`,
          riskLevel: expiryDays < 0 ? "High" : "Medium",
          recommendation: "Initiate renewal or audit remediation review before expiry.",
          policyContext: policyContextFor({ policyNames: contractExpiryPolicyNames, ruleCode: "LEG_CONTRACT_EXPIRY" }),
          sourceSection: "contractDetails",
          sourceRowId: getSourceRowId("contractDetails", contract, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("contractDetails", contract, index, { expiryDays })
        })
      );
    }

    if (!isYes(contract.signatureFound)) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Signature mandatory",
          documentName: label,
          extractedValue: contract.signatureFound,
          expectedValue: "Yes",
          reason: `${label} does not have signature evidence.`,
          riskLevel: "High",
          recommendation: "Obtain signed contract copy before relying on the agreement.",
          policyContext: policyContextFor({ policyNames: signaturePolicyNames, ruleCode: "LEG_SIGNATURE_MISSING" }),
          sourceSection: "contractDetails",
          sourceRowId: getSourceRowId("contractDetails", contract, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("contractDetails", contract, index)
        })
      );
    }

    if (!isYes(contract.stampFound)) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Stamp mandatory where applicable",
          documentName: label,
          extractedValue: contract.stampFound,
          expectedValue: "Yes",
          reason: `${label} does not have stamp evidence.`,
          riskLevel: "Medium",
          recommendation: "Verify stamp applicability and obtain stamped copy where required.",
          policyContext: policyContextFor({ policyNames: stampPolicyNames, ruleCode: "LEG_STAMP_MISSING" }),
          sourceSection: "contractDetails",
          sourceRowId: getSourceRowId("contractDetails", contract, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("contractDetails", contract, index)
        })
      );
    }
  });

  data.clauseReview.forEach((clause, index) => {
    const checks = [
      ["Penalty clause mandatory", "penaltyClausePresent", "Penalty clause", penaltyClausePolicyNames, "LEG_PENALTY_CLAUSE_MISSING"],
      ["Termination clause mandatory", "terminationClausePresent", "Termination clause", terminationClausePolicyNames, "LEG_TERMINATION_CLAUSE_MISSING"],
      ["Data privacy clause mandatory", "dataPrivacyClausePresent", "Data privacy clause", privacyClausePolicyNames, "LEG_PRIVACY_CLAUSE_MISSING"]
    ];

    checks.forEach(([issueType, field, label, policyNames, ruleCode]) => {
      if (!isYes(clause[field])) {
        generatedFindings.push(
          createFinding({
            auditId,
            issueType,
            documentName: `Clause review row ${index + 1}`,
            extractedValue: clause[field],
            expectedValue: "Yes",
            reason: `${label} is not present.`,
            riskLevel: field === "dataPrivacyClausePresent" ? "High" : "Medium",
            recommendation: `Add or review ${label.toLowerCase()} before legal clearance.`,
            policyContext: policyContextFor({ policyNames, ruleCode }),
            sourceSection: "clauseReview",
            sourceRowId: getSourceRowId("clauseReview", clause, index),
            sourceRowIndex: index,
            sourceMetadata: buildSourceMetadata("clauseReview", clause, index, { field })
          })
        );
      }
    });
  });

  data.licenseDetails.forEach((license, index) => {
    const expiryDays = daysUntil(license.expiryDate);

    if (expiryDays !== null && expiryDays <= licenseAlertDays) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "License expiry alert",
          documentName: license.licenseNumber || `License row ${index + 1}`,
          extractedValue: license.expiryDate,
          expectedValue: `More than ${licenseAlertDays} days remaining`,
          reason: `License expires in ${expiryDays} day(s).`,
          riskLevel: expiryDays < 0 ? "High" : "Medium",
          recommendation: "Start renewal process and retain proof of renewal filing.",
          policyContext: policyContextFor({ policyNames: licenseExpiryPolicyNames, ruleCode: "LEG_LICENSE_EXPIRY" }),
          sourceSection: "licenseDetails",
          sourceRowId: getSourceRowId("licenseDetails", license, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("licenseDetails", license, index, { expiryDays })
        })
      );
    }
  });

  data.complianceDetails.forEach((compliance, index) => {
    const dueDate = toDate(compliance.dueDate);
    const completionDate = toDate(compliance.completionDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (
      ((dueDate && completionDate && completionDate > dueDate) || (dueDate && !completionDate && dueDate < today))
    ) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Compliance due date missed",
          documentName: compliance.complianceName || `Compliance row ${index + 1}`,
          extractedValue: compliance.completionDate || "Not completed",
          expectedValue: compliance.dueDate,
          reason: `${compliance.complianceName || "Compliance"} due date was missed.`,
          riskLevel: "Critical",
          recommendation: "Escalate missed compliance and retain remediation proof.",
          policyContext: policyContextFor({ policyNames: complianceDueDatePolicyNames, ruleCode: "LEG_COMPLIANCE_DUE_DATE_MISSED" }),
          sourceSection: "complianceDetails",
          sourceRowId: getSourceRowId("complianceDetails", compliance, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("complianceDetails", compliance, index)
        })
      );
    }
  });

  data.litigationNotice.forEach((notice, index) => {
    const label = notice.caseNumber || `Notice row ${index + 1}`;

    if (!String(notice.currentStatus || "").trim()) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Legal notice should have status",
          documentName: label,
          extractedValue: "",
          expectedValue: "Current status available",
          reason: `${label} does not have a current status.`,
          riskLevel: "Medium",
          recommendation: "Update current status for legal tracking.",
          policyContext: policyContextFor({ policyNames: legalNoticeStatusPolicyNames, ruleCode: "LEG_NOTICE_STATUS_MISSING" }),
          sourceSection: "litigationNotice",
          sourceRowId: getSourceRowId("litigationNotice", notice, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("litigationNotice", notice, index)
        })
      );
    }

    if (
      String(notice.caseNumber || "").trim() &&
      !String(notice.nextHearingDate || "").trim()
    ) {
      generatedFindings.push(
        createFinding({
          auditId,
          issueType: "Court case should have next hearing date",
          documentName: label,
          extractedValue: "",
          expectedValue: "Next hearing date available",
          reason: `${label} does not have next hearing date.`,
          riskLevel: "High",
          recommendation: "Record next hearing date and responsible counsel.",
          policyContext: policyContextFor({ policyNames: hearingDatePolicyNames, ruleCode: "LEG_NEXT_HEARING_DATE_MISSING" }),
          sourceSection: "litigationNotice",
          sourceRowId: getSourceRowId("litigationNotice", notice, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("litigationNotice", notice, index)
        })
      );
    }
  });

  await LegalFinding.deleteMany({ auditId, status: "Generated" });
  const findings = generatedFindings.length > 0 ? await LegalFinding.create(generatedFindings) : [];
  const riskScore = calculateRiskScore(findings);
  const documentCount = await LegalDocument.countDocuments({ auditId });
  const hasExtractedRows = [
    data.contractDetails,
    data.clauseReview,
    data.licenseDetails,
    data.complianceDetails,
    data.litigationNotice
  ].some((section) => Array.isArray(section) && section.length > 0);
  const finalStatus = calculateFinalStatus({ findings, riskScore, documentCount, hasExtractedRows });

  const updatedAudit = await LegalAudit.findOneAndUpdate(
    { auditId },
    {
      riskScore,
      finalStatus,
      status: "Rules Compared"
    },
    { new: true, runValidators: true }
  ).populate("createdBy", "name email role");

  return {
    audit: updatedAudit,
    findings,
    summary: {
      totalFindings: findings.length,
      highRiskFindings: findings.filter((finding) => ["High", "Critical"].includes(finding.riskLevel)).length,
      mediumRiskFindings: findings.filter((finding) => finding.riskLevel === "Medium").length,
      lowRiskFindings: findings.filter((finding) => finding.riskLevel === "Low").length,
      riskScore,
      riskBand: riskScore <= 30 ? "Low" : riskScore <= 70 ? "Medium" : "High",
      finalStatus
    }
  };
};
