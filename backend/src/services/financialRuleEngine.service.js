import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import { Policy } from "../models/Policy.js";
import { defaultFinancialPolicies } from "../data/defaultPolicies.js";
import { ApiError } from "../utils/apiError.js";
import { REVIEW_COMPLETE_STATUSES } from "../utils/auditStatus.js";

const DEFAULT_LIMITS = {
  daAmount: 200,
  faAmount: 400,
  fuelMileage: 15,
  fuelRate: 102,
  hotelPerNight: 3000,
  gstThreshold: 5000
};

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const moneyDiff = (claimed, verified) => Math.max(toNumber(claimed) - toNumber(verified), 0);

const normalize = (value) => String(value || "").trim().toLowerCase();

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
  return defaultFinancialPolicies.find((policy) => normalizedNames.includes(normalize(policy.policyName)));
};

const getPolicyLimit = (policies, policyNames, key, fallback, auditType = "") => {
  const policy = getPolicyByName(policies, policyNames, auditType);
  const value = policy?.limits?.[key] ?? policy?.conditions?.[key];
  return value === undefined ? fallback : toNumber(value);
};

const serializePolicySnapshot = (policy, { ruleCode, fallbackPolicyName, auditType }) => ({
  source: policy?._id ? "Company" : "System Default",
  policyId: policy?._id || null,
  policyName: policy?.policyName || fallbackPolicyName,
  auditCategory: policy?.auditCategory || "Financial",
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
  String(row?._id || row?.id || row?.rowId || row?.lineId || `${section}-${index + 1}`);

const buildSourceMetadata = (section, row, index, extra = {}) => ({
  section,
  rowIndex: index,
  rowLabel: row?.description || row?.invoiceNumber || row?.hotelName || row?.plazaName || row?.vehicleNumber || "",
  ...extra
});

const levelForAmount = (amount, preferredLevel) => {
  if (preferredLevel) return preferredLevel;
  if (amount >= 5000) return "High";
  if (amount >= 1000) return "Medium";
  return "Low";
};

const createFinding = ({
  auditId,
  findingType,
  category,
  claimedValue,
  verifiedValue,
  difference,
  reason,
  riskLevel,
  recommendation,
  sourceDocument,
  policyContext,
  sourceSection,
  sourceRowId,
  sourceRowIndex,
  sourceMetadata,
  sourceDocumentMetadata,
  recoverySuggested,
  aiExplanation
}) => ({
  auditId,
  findingType,
  category,
  claimedValue: toNumber(claimedValue),
  verifiedValue: toNumber(verifiedValue),
  difference: toNumber(difference),
  reason,
  riskLevel: levelForAmount(toNumber(difference), riskLevel),
  severity: levelForAmount(toNumber(difference), riskLevel),
  recommendation,
  recoverySuggested: toNumber(recoverySuggested ?? difference),
  aiExplanation: aiExplanation || reason,
  policyId: policyContext?.policy?._id,
  policyName: policyContext?.policyName || "",
  policySnapshot: policyContext?.policySnapshot || {},
  ruleCode: policyContext?.ruleCode || "",
  sourceSection,
  sourceRowId,
  sourceRowIndex,
  sourceMetadata: sourceMetadata || {},
  sourceDocument,
  sourceDocumentMetadata: sourceDocumentMetadata || {},
  generatedAt: new Date(),
  status: "Generated"
});

const sumBy = (items, key) => items.reduce((total, item) => total + toNumber(item[key]), 0);

const calculateRiskScore = (findings, totalObjectionableAmount) => {
  const severityScore = findings.reduce((score, finding) => {
    if (finding.riskLevel === "Critical") return score + 25;
    if (finding.riskLevel === "High") return score + 18;
    if (finding.riskLevel === "Medium") return score + 10;
    return score + 5;
  }, 0);
  const amountScore = Math.min(30, Math.floor(totalObjectionableAmount / 1000));

  return Math.min(100, severityScore + amountScore);
};

const calculateFinalStatus = (findings, riskScore) => {
  if (findings.length === 0) return "Clean";
  if (findings.some((finding) => finding.findingType === "Supporting document missing")) {
    return "Insufficient Documents";
  }
  if (riskScore >= 71) return "High Risk";
  return "Objection Found";
};

const hasDocument = (documents, expectedTypes) => {
  const expected = expectedTypes.map(normalize);
  return documents.some((document) => expected.includes(normalize(document.documentType)));
};

export const runFinancialRuleEngine = async (auditId) => {
  const audit = await FinancialAudit.findOne({ auditId });

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  if (!audit.reviewCompleted && !REVIEW_COMPLETE_STATUSES.includes(audit.status)) {
    throw new ApiError(400, "Complete and save the review workspace before running the audit");
  }

  const [policies, documents] = await Promise.all([
    Policy.find({ auditCategory: "Financial", isActive: true }).lean(),
    FinancialDocument.find({ auditId }).lean()
  ]);

  const data = {
    expenseStatementEntries: [],
    hotelDetails: [],
    fuelDetails: [],
    tollDetails: [],
    invoiceDetails: [],
    ...(audit.extractedData || {})
  };
  const auditType = audit.auditType || "Financial Audit";
  const policyContextFor = (config) => resolvePolicyContext(policies, { ...config, auditType });

  const daPolicyNames = ["DA amount allowed"];
  const faPolicyNames = ["FA amount allowed", "Food limit exceeded"];
  const fuelMileagePolicyNames = ["Fuel mileage"];
  const fuelRatePolicyNames = ["Fuel rate"];
  const hotelPolicyNames = ["Hotel limit exceeded", "Hotel max amount per night"];
  const tollPolicyNames = ["Toll must match FASTag statement"];
  const invoiceAmountPolicyNames = ["Amount mismatch", "Invoice claimed vs verified mismatch"];
  const gstPolicyNames = ["GST missing above limit", "GST required for invoices above 5000"];
  const duplicateInvoicePolicyNames = ["Duplicate invoice", "Duplicate invoice number not allowed"];
  const reconciliationPolicyNames = ["Amount mismatch", "Total claimed amount must match statement total"];
  const supportingDocumentPolicyNames = ["Missing receipt", "Supporting document required for every claim"];

  const daLimit = getPolicyLimit(policies, daPolicyNames, "amount", DEFAULT_LIMITS.daAmount, auditType);
  const faLimit = getPolicyLimit(policies, faPolicyNames, "amount", DEFAULT_LIMITS.faAmount, auditType);
  const fuelMileageLimit = getPolicyLimit(policies, fuelMileagePolicyNames, "mileage", DEFAULT_LIMITS.fuelMileage, auditType);
  const fuelRateLimit = getPolicyLimit(policies, fuelRatePolicyNames, "amount", DEFAULT_LIMITS.fuelRate, auditType);
  const hotelPerNightLimit = getPolicyLimit(policies, hotelPolicyNames, "amount", DEFAULT_LIMITS.hotelPerNight, auditType);
  const gstThreshold = getPolicyLimit(policies, gstPolicyNames, "threshold", DEFAULT_LIMITS.gstThreshold, auditType);

  const generatedFindings = [];

  data.expenseStatementEntries.forEach((entry, index) => {
    const mode = normalize(entry.mode);
    const claimedAmount = toNumber(entry.claimedAmount);
    const label = entry.description || `Expense statement row ${index + 1}`;

    if (mode === "da" && claimedAmount > daLimit) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "DA amount mismatch",
          category: "Expense Statement",
          claimedValue: claimedAmount,
          verifiedValue: daLimit,
          difference: moneyDiff(claimedAmount, daLimit),
          reason: `${label} exceeds DA limit of ${daLimit} per day.`,
          recommendation: "Restrict DA claim to the active financial policy limit.",
          policyContext: policyContextFor({ policyNames: daPolicyNames, ruleCode: "FIN_DA_LIMIT" }),
          sourceSection: "expenseStatementEntries",
          sourceRowId: getSourceRowId("expenseStatementEntries", entry, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("expenseStatementEntries", entry, index, { mode: entry.mode })
        })
      );
    }

    if (mode === "fa" && claimedAmount > faLimit) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "FA amount mismatch",
          category: "Expense Statement",
          claimedValue: claimedAmount,
          verifiedValue: faLimit,
          difference: moneyDiff(claimedAmount, faLimit),
          reason: `${label} exceeds FA limit of ${faLimit} per day.`,
          recommendation: "Restrict FA claim to the active financial policy limit.",
          policyContext: policyContextFor({ policyNames: faPolicyNames, ruleCode: "FIN_FA_LIMIT" }),
          sourceSection: "expenseStatementEntries",
          sourceRowId: getSourceRowId("expenseStatementEntries", entry, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("expenseStatementEntries", entry, index, { mode: entry.mode })
        })
      );
    }
  });

  data.fuelDetails.forEach((fuel, index) => {
    const claimedAmount = toNumber(fuel.claimedAmount);
    const quantity = toNumber(fuel.fuelQuantity);
    const submittedRate = toNumber(fuel.fuelRate);
    const expectedAmount = quantity * fuelRateLimit;
    const actualMileage = toNumber(fuel.mileage) || (quantity > 0 ? toNumber(fuel.distanceKm) / quantity : 0);

    if (quantity > 0 && Math.abs(claimedAmount - expectedAmount) > 1) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Fuel calculation mismatch",
          category: "Fuel",
          claimedValue: claimedAmount,
          verifiedValue: expectedAmount,
          difference: Math.abs(claimedAmount - expectedAmount),
          reason: `Fuel row ${index + 1} does not match ${quantity} litres at policy rate ${fuelRateLimit}. Submitted rate: ${submittedRate || "not entered"}.`,
          recommendation: "Recalculate fuel claim using active policy fuel rate.",
          policyContext: policyContextFor({ policyNames: fuelRatePolicyNames, ruleCode: "FIN_FUEL_RATE" }),
          sourceSection: "fuelDetails",
          sourceRowId: getSourceRowId("fuelDetails", fuel, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("fuelDetails", fuel, index, { quantity, submittedRate })
        })
      );
    }

    if (actualMileage > 0 && actualMileage < fuelMileageLimit) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Fuel mileage mismatch",
          category: "Fuel",
          claimedValue: claimedAmount,
          verifiedValue: 0,
          difference: claimedAmount,
          reason: `Fuel row ${index + 1} mileage ${actualMileage.toFixed(2)} km/litre is below policy mileage ${fuelMileageLimit} km/litre.`,
          riskLevel: "Medium",
          recommendation: "Verify odometer evidence and restrict unsupported fuel claim.",
          policyContext: policyContextFor({ policyNames: fuelMileagePolicyNames, ruleCode: "FIN_FUEL_MILEAGE" }),
          sourceSection: "fuelDetails",
          sourceRowId: getSourceRowId("fuelDetails", fuel, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("fuelDetails", fuel, index, { actualMileage })
        })
      );
    }
  });

  data.hotelDetails.forEach((hotel, index) => {
    const claimedAmount = toNumber(hotel.claimedAmount);
    const nights = Math.max(toNumber(hotel.numberOfNights), 1);
    const allowedAmount = hotelPerNightLimit * nights;

    if (claimedAmount > allowedAmount) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Hotel limit exceeded",
          category: "Hotel",
          claimedValue: claimedAmount,
          verifiedValue: allowedAmount,
          difference: moneyDiff(claimedAmount, allowedAmount),
          reason: `${hotel.hotelName || `Hotel row ${index + 1}`} exceeds ${hotelPerNightLimit} per night for ${nights} night(s).`,
          recommendation: "Cap hotel reimbursement to policy limit.",
          policyContext: policyContextFor({ policyNames: hotelPolicyNames, ruleCode: "FIN_HOTEL_LIMIT" }),
          sourceSection: "hotelDetails",
          sourceRowId: getSourceRowId("hotelDetails", hotel, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("hotelDetails", hotel, index, { nights, allowedAmount })
        })
      );
    }
  });

  data.tollDetails.forEach((toll, index) => {
    const claimedAmount = toNumber(toll.claimedAmount);
    const verifiedAmount = toNumber(toll.verifiedAmount);

    if (claimedAmount !== verifiedAmount) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Toll claimed vs verified mismatch",
          category: "Toll",
          claimedValue: claimedAmount,
          verifiedValue: verifiedAmount,
          difference: Math.abs(claimedAmount - verifiedAmount),
          reason: `${toll.plazaName || `Toll row ${index + 1}`} claimed amount does not match verified FASTag amount.`,
          recommendation: "Reconcile toll claim with FASTag statement.",
          policyContext: policyContextFor({ policyNames: tollPolicyNames, ruleCode: "FIN_TOLL_MATCH" }),
          sourceSection: "tollDetails",
          sourceRowId: getSourceRowId("tollDetails", toll, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("tollDetails", toll, index)
        })
      );
    }
  });

  const invoiceNumbers = new Map();
  data.invoiceDetails.forEach((invoice, index) => {
    const claimedAmount = toNumber(invoice.claimedAmount);
    const verifiedAmount = toNumber(invoice.verifiedAmount);
    const invoiceNumber = normalize(invoice.invoiceNumber);

    if (claimedAmount !== verifiedAmount) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Invoice claimed vs verified mismatch",
          category: "Invoice",
          claimedValue: claimedAmount,
          verifiedValue: verifiedAmount,
          difference: Math.abs(claimedAmount - verifiedAmount),
          reason: `${invoice.vendorName || `Invoice row ${index + 1}`} claimed amount does not match verified amount.`,
          recommendation: "Verify invoice value against payment proof and purchase order.",
          policyContext: policyContextFor({ policyNames: invoiceAmountPolicyNames, ruleCode: "FIN_INVOICE_AMOUNT_MISMATCH" }),
          sourceSection: "invoiceDetails",
          sourceRowId: getSourceRowId("invoiceDetails", invoice, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("invoiceDetails", invoice, index, { invoiceNumber: invoice.invoiceNumber })
        })
      );
    }

    if (claimedAmount > gstThreshold && !String(invoice.gstin || "").trim()) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "GST missing",
          category: "Invoice",
          claimedValue: claimedAmount,
          verifiedValue: 0,
          difference: claimedAmount,
          reason: `${invoice.vendorName || `Invoice row ${index + 1}`} exceeds ${gstThreshold} but GSTIN is missing.`,
          riskLevel: "High",
          recommendation: "Request GST-compliant invoice before report generation.",
          policyContext: policyContextFor({ policyNames: gstPolicyNames, ruleCode: "FIN_GST_MISSING_ABOVE_LIMIT" }),
          sourceSection: "invoiceDetails",
          sourceRowId: getSourceRowId("invoiceDetails", invoice, index),
          sourceRowIndex: index,
          sourceMetadata: buildSourceMetadata("invoiceDetails", invoice, index, { invoiceNumber: invoice.invoiceNumber, threshold: gstThreshold })
        })
      );
    }

    if (invoiceNumber) {
      const seenCount = invoiceNumbers.get(invoiceNumber) || 0;
      invoiceNumbers.set(invoiceNumber, seenCount + 1);

      if (seenCount >= 1) {
        generatedFindings.push(
          createFinding({
            auditId,
            findingType: "Duplicate invoice number",
            category: "Invoice",
            claimedValue: claimedAmount,
            verifiedValue: 0,
            difference: claimedAmount,
            reason: `Invoice number ${invoice.invoiceNumber} is duplicated.`,
            riskLevel: "High",
            recommendation: "Reject duplicate invoice claim or obtain clarification.",
            policyContext: policyContextFor({ policyNames: duplicateInvoicePolicyNames, ruleCode: "FIN_DUPLICATE_INVOICE" }),
            sourceSection: "invoiceDetails",
            sourceRowId: getSourceRowId("invoiceDetails", invoice, index),
            sourceRowIndex: index,
            sourceMetadata: buildSourceMetadata("invoiceDetails", invoice, index, { invoiceNumber: invoice.invoiceNumber })
          })
        );
      }
    }
  });

  const statementTotal = sumBy(data.expenseStatementEntries, "claimedAmount");
  const detailClaimedTotal =
    sumBy(data.hotelDetails, "claimedAmount") +
    sumBy(data.fuelDetails, "claimedAmount") +
    sumBy(data.tollDetails, "claimedAmount") +
    sumBy(data.invoiceDetails, "claimedAmount");

  if (statementTotal > 0 && detailClaimedTotal > 0 && Math.abs(statementTotal - detailClaimedTotal) > 1) {
    generatedFindings.push(
      createFinding({
        auditId,
        findingType: "Total claimed amount mismatch",
        category: "Reconciliation",
        claimedValue: statementTotal,
        verifiedValue: detailClaimedTotal,
        difference: Math.abs(statementTotal - detailClaimedTotal),
        reason: "Expense statement total does not match supporting document total.",
        riskLevel: "Medium",
        recommendation: "Reconcile statement total with supporting documents before report generation.",
        policyContext: policyContextFor({ policyNames: reconciliationPolicyNames, ruleCode: "FIN_TOTAL_AMOUNT_MISMATCH" }),
        sourceSection: "reconciliation",
        sourceRowId: "reconciliation-total-1",
        sourceRowIndex: 0,
        sourceMetadata: {
          statementTotal,
          detailClaimedTotal
        }
      })
    );
  }

  const claimSectionRequirements = [
    { hasRows: data.expenseStatementEntries.length > 0, types: ["Expense Statement"], label: "Expense Statement" },
    { hasRows: data.hotelDetails.length > 0, types: ["Hotel Bill"], label: "Hotel Bill" },
    { hasRows: data.fuelDetails.length > 0, types: ["Fuel Bill"], label: "Fuel Bill" },
    { hasRows: data.tollDetails.length > 0, types: ["Toll / FASTag Statement"], label: "Toll / FASTag Statement" },
    { hasRows: data.invoiceDetails.length > 0, types: ["Invoice"], label: "Invoice" }
  ];

  claimSectionRequirements.forEach((requirement) => {
    if (requirement.hasRows && !hasDocument(documents, requirement.types)) {
      generatedFindings.push(
        createFinding({
          auditId,
          findingType: "Supporting document missing",
          category: "Documentation",
          claimedValue: 0,
          verifiedValue: 0,
          difference: 0,
          reason: `${requirement.label} data exists but matching supporting document is not uploaded.`,
          riskLevel: "High",
          recommendation: "Upload mandatory supporting document before review.",
          policyContext: policyContextFor({ policyNames: supportingDocumentPolicyNames, ruleCode: "FIN_SUPPORTING_DOCUMENT_MISSING" }),
          sourceSection: "documents",
          sourceRowId: normalize(requirement.label).replace(/\s+/g, "-") || "documents-1",
          sourceMetadata: {
            expectedTypes: requirement.types,
            label: requirement.label
          },
          sourceDocumentMetadata: {
            uploadedDocumentTypes: documents.map((document) => document.documentType)
          },
          recoverySuggested: 0
        })
      );
    }
  });

  await FinancialFinding.deleteMany({ auditId, status: "Generated" });
  const findings = generatedFindings.length > 0 ? await FinancialFinding.create(generatedFindings) : [];

  const totalClaimedAmount = statementTotal || detailClaimedTotal;
  const totalVerifiedAmount = Math.max(totalClaimedAmount - findings.reduce((total, finding) => total + Math.max(toNumber(finding.difference), 0), 0), 0);
  const totalObjectionableAmount = findings.reduce((total, finding) => total + Math.max(toNumber(finding.difference), 0), 0);
  const riskScore = calculateRiskScore(findings, totalObjectionableAmount);
  const finalStatus = calculateFinalStatus(findings, riskScore);

  const updatedAudit = await FinancialAudit.findOneAndUpdate(
    { auditId },
    {
      totalClaimedAmount,
      totalVerifiedAmount,
      totalObjectionableAmount,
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
      totalClaimedAmount,
      totalVerifiedAmount,
      totalObjectionableAmount,
      recoverySuggested: totalObjectionableAmount,
      riskScore,
      riskBand: riskScore <= 30 ? "Low" : riskScore <= 70 ? "Medium" : "High",
      finalStatus
    }
  };
};
