import { AuditReport, AUDIT_TYPES } from "../models/AuditReport.js";
import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { ObjectionableItem } from "../models/ObjectionableItem.js";
import {
  streamFinancialObjectionWorkbook,
  streamFinancialReportExcel,
  streamFinancialReportPdf
} from "../services/financialReport.service.js";
import {
  streamLegalObjectionWorkbook,
  streamLegalReportExcel,
  streamLegalReportPdf
} from "../services/legalReport.service.js";
import { streamAuditReportPdf } from "../services/pdf.service.js";
import { clearDashboardStatsCache, getDashboardStatsPayload } from "../services/dashboardStats.service.js";
import { ApiError } from "../utils/apiError.js";
import { auditStatusQueryValues, canonicalAuditPayloads, normalizeAuditStatus } from "../utils/auditStatus.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildPagination, parsePaginationQuery, slicePage } from "../utils/pagination.js";

const IN_PROGRESS_STATUS_VALUES = [
  ...auditStatusQueryValues("Draft"),
  ...auditStatusQueryValues("Documents Uploaded"),
  ...auditStatusQueryValues("Extracted"),
  ...auditStatusQueryValues("Review Completed")
];

const COMPLETED_STATUS_VALUES = [
  ...auditStatusQueryValues("Rules Compared"),
  ...auditStatusQueryValues("Report Generated")
];

export const getDashboardStats = asyncHandler(async (req, res) => {
  const dashboard = await getDashboardStatsPayload();

  res.json({
    success: true,
    dashboard
  });
});

export const listReports = asyncHandler(async (req, res) => {
  const { type, status } = req.query;
  const filter = {};

  if (type) filter.type = type;
  if (status) filter.status = { $in: auditStatusQueryValues(status) };

  const reports = await AuditReport.find(filter).sort({ createdAt: -1 }).populate("createdBy", "name role");

  res.json({
    success: true,
    reports
  });
});

export const createReport = asyncHandler(async (req, res) => {
  const report = await AuditReport.create({
    ...req.body,
    status: normalizeAuditStatus(req.body.status),
    createdBy: req.user._id
  });

  clearDashboardStatsCache();

  res.status(201).json({
    success: true,
    report
  });
});

export const getReport = asyncHandler(async (req, res) => {
  const report = await AuditReport.findById(req.params.id).populate("createdBy", "name role");

  if (!report) {
    throw new ApiError(404, "Audit report not found");
  }

  res.json({
    success: true,
    report
  });
});

export const downloadReportPdf = asyncHandler(async (req, res) => {
  const report = await AuditReport.findById(req.params.id);

  if (!report) {
    throw new ApiError(404, "Audit report not found");
  }

  streamAuditReportPdf(report, res);
});

const escapeRegex = (value) => String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const dateRangeFilter = ({ dateFrom, dateTo }) => {
  if (!dateFrom && !dateTo) return undefined;

  const range = {};
  if (dateFrom) range.$gte = new Date(dateFrom);
  if (dateTo) {
    const endDate = new Date(dateTo);
    endDate.setHours(23, 59, 59, 999);
    range.$lte = endDate;
  }

  return range;
};

const getFinancialObjectionableData = async (query) => {
  const { auditId, employeeName, category, riskLevel, finalStatus, dateFrom, dateTo } = query;
  const findingFilter = { status: "Generated" };
  const auditFilter = {};

  if (category) findingFilter.category = category;
  if (riskLevel) findingFilter.riskLevel = riskLevel;
  const createdAt = dateRangeFilter({ dateFrom, dateTo });
  if (createdAt) findingFilter.createdAt = createdAt;

  if (auditId) auditFilter.auditId = new RegExp(escapeRegex(auditId), "i");
  if (employeeName) auditFilter.employeeName = new RegExp(escapeRegex(employeeName), "i");
  if (finalStatus) auditFilter.finalStatus = finalStatus;

  let auditMap = new Map();
  if (Object.keys(auditFilter).length > 0) {
    const audits = await FinancialAudit.find(auditFilter)
      .select("auditId employeeName department finalStatus companyName branch")
      .lean();
    const auditIds = audits.map((audit) => audit.auditId);
    findingFilter.auditId = { $in: auditIds };
    auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  }

  const findings = await FinancialFinding.find(findingFilter)
    .sort({ createdAt: -1 })
    .populate("sourceDocument", "fileName documentType")
    .lean();

  if (auditMap.size === 0 && findings.length > 0) {
    const audits = await FinancialAudit.find({ auditId: { $in: findings.map((finding) => finding.auditId) } })
      .select("auditId employeeName department finalStatus companyName branch")
      .lean();
    auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  }

  return findings.map((finding) => {
    const audit = auditMap.get(finding.auditId) || {};
    return {
      _id: finding._id,
      type: "Financial",
      auditId: finding.auditId,
      issue: finding.findingType,
      category: finding.category,
      claimedValue: finding.claimedValue,
      verifiedValue: finding.verifiedValue,
      difference: finding.difference,
      reason: finding.reason,
      riskLevel: finding.riskLevel,
      recommendation: finding.recommendation,
      sourceDocument: finding.sourceDocument?.fileName || finding.sourceDocument?.documentType || "Not available",
      status: finding.status,
      employeeName: audit.employeeName || "",
      department: audit.department || "",
      finalStatus: audit.finalStatus || "",
      companyName: audit.companyName || "",
      branch: audit.branch || "",
      reportPath: `/financial/reports/${finding.auditId}`,
      createdAt: finding.createdAt
    };
  });
};

const getLegalObjectionableData = async (query) => {
  const { auditId, department, issueType, riskLevel, dateFrom, dateTo } = query;
  const findingFilter = { status: "Generated" };
  const auditFilter = {};

  if (issueType) findingFilter.issueType = new RegExp(escapeRegex(issueType), "i");
  if (riskLevel) findingFilter.riskLevel = riskLevel;
  const createdAt = dateRangeFilter({ dateFrom, dateTo });
  if (createdAt) findingFilter.createdAt = createdAt;

  if (auditId) auditFilter.auditId = new RegExp(escapeRegex(auditId), "i");
  if (department) auditFilter.department = new RegExp(escapeRegex(department), "i");

  let auditMap = new Map();
  if (Object.keys(auditFilter).length > 0) {
    const audits = await LegalAudit.find(auditFilter)
      .select("auditId department finalStatus companyName branch legalAuditType responsiblePerson")
      .lean();
    const auditIds = audits.map((audit) => audit.auditId);
    findingFilter.auditId = { $in: auditIds };
    auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  }

  const findings = await LegalFinding.find(findingFilter).sort({ createdAt: -1 }).lean();

  if (auditMap.size === 0 && findings.length > 0) {
    const audits = await LegalAudit.find({ auditId: { $in: findings.map((finding) => finding.auditId) } })
      .select("auditId department finalStatus companyName branch legalAuditType responsiblePerson")
      .lean();
    auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  }

  return findings.map((finding) => {
    const audit = auditMap.get(finding.auditId) || {};
    return {
      _id: finding._id,
      type: "Legal",
      auditId: finding.auditId,
      issue: finding.issueType,
      extractedValue: finding.extractedValue,
      expectedValue: finding.expectedValue,
      reason: finding.reason,
      riskLevel: finding.riskLevel,
      recommendation: finding.recommendation,
      sourceDocument: finding.documentName || "Not available",
      status: finding.status,
      department: audit.department || "",
      finalStatus: audit.finalStatus || "",
      companyName: audit.companyName || "",
      branch: audit.branch || "",
      legalAuditType: audit.legalAuditType || "",
      responsiblePerson: audit.responsiblePerson || "",
      reportPath: `/legal/reports/${finding.auditId}`,
      createdAt: finding.createdAt
    };
  });
};

export const getObjectionableData = asyncHandler(async (req, res) => {
  const { type = "Financial" } = req.query;
  const findings =
    type === "Legal" ? await getLegalObjectionableData(req.query) : await getFinancialObjectionableData(req.query);

  res.json({
    success: true,
    type,
    findings
  });
});

const riskRank = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4
};

const highestRiskFromFindings = (findings) =>
  findings.reduce(
    (highest, finding) =>
      (riskRank[finding.riskLevel] || 0) > (riskRank[highest] || 0) ? finding.riskLevel : highest,
    findings.length ? "Low" : "Clean"
  );

const formatObjectionReportId = (auditId, type) => {
  const number = String(auditId || "").match(/\d+/)?.[0];
  const prefix = type === "Legal" ? "OBJ-LEG" : "OBJ-FIN";
  return `${prefix}-${String(number || auditId || "0").padStart(6, "0")}`;
};

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const isHighRiskFinding = (finding) => ["High", "Critical", "High Risk"].includes(finding?.riskLevel);

const sumFindingDifference = (findings) => findings.reduce((total, finding) => total + toNumber(finding.difference), 0);

const hasObjectionForFindings = (findings) => {
  if (!findings.length) return false;
  return sumFindingDifference(findings) > 0 || findings.some(isHighRiskFinding);
};

const sortReportRows = (rows, query, fallback = "latestFindingDate") => {
  const allowedSortFields = [
    "objectionReportId",
    "auditId",
    "employeeName",
    "department",
    "companyName",
    "totalFindings",
    "amountUnderObjection",
    "recoverySuggested",
    "highestRisk",
    "finalStatus",
    "createdAt",
    "latestFindingDate"
  ];
  const sortBy = allowedSortFields.includes(query.sortBy) ? query.sortBy : fallback;
  const direction = String(query.sortOrder || "desc").toLowerCase() === "asc" ? 1 : -1;

  return [...rows].sort((a, b) => {
    const left = a[sortBy] ?? "";
    const right = b[sortBy] ?? "";

    if (sortBy.includes("Date") || sortBy === "createdAt") {
      return (new Date(left || 0) - new Date(right || 0)) * direction;
    }

    if (typeof left === "number" || typeof right === "number") {
      return (toNumber(left) - toNumber(right)) * direction;
    }

    return String(left).localeCompare(String(right)) * direction;
  });
};

const filterReportRows = (reports, query, fields) => {
  const search = query.search || query.q;
  const needle = String(search || "").trim().toLowerCase();

  return reports.filter((report) => {
    const matchesSearch =
      !needle ||
      fields
        .map((field) => report[field])
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    const matchesStatus = !query.status || report.finalStatus === query.status;
    const matchesFinalStatus = !query.finalStatus || report.finalStatus === query.finalStatus;
    const matchesRisk = !query.risk || report.highestRisk === query.risk || report.finalStatus === query.risk;
    const matchesDepartment =
      !query.department || String(report.department || "").toLowerCase().includes(String(query.department).toLowerCase());
    const matchesAuditType =
      !query.auditType ||
      String(report.auditType || report.legalAuditType || "").toLowerCase().includes(String(query.auditType).toLowerCase());

    return matchesSearch && matchesStatus && matchesFinalStatus && matchesRisk && matchesDepartment && matchesAuditType;
  });
};

const getFindingCreatedAtFilter = (query) => {
  const createdAt = dateRangeFilter(query);
  return createdAt ? { createdAt } : {};
};

const getFinancialObjectionReports = async (query = {}) => {
  const findingFilter = {
    status: "Generated",
    ...getFindingCreatedAtFilter(query)
  };

  if (query.risk) findingFilter.riskLevel = query.risk;
  if (query.category) findingFilter.category = query.category;

  const findings = await FinancialFinding.find(findingFilter)
    .sort({ createdAt: -1 })
    .populate("sourceDocument", "fileName documentType")
    .lean();
  const auditIds = [...new Set(findings.map((finding) => finding.auditId).filter(Boolean))];
  const audits = await FinancialAudit.find({ auditId: { $in: auditIds } })
    .select("auditId employeeName department companyName branch finalStatus auditType archivedAt createdAt updatedAt")
    .lean();
  const auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  const grouped = new Map();

  findings.forEach((finding) => {
    const group = grouped.get(finding.auditId) || [];
    group.push(finding);
    grouped.set(finding.auditId, group);
  });

  const reports = [...grouped.entries()]
    .map(([auditId, auditFindings]) => {
      const audit = auditMap.get(auditId) || {};
      const latestFindingDate = auditFindings.reduce(
        (latest, finding) => (new Date(finding.createdAt) > new Date(latest) ? finding.createdAt : latest),
        auditFindings[0]?.createdAt
      );
      const amountUnderObjection = auditFindings.reduce((total, finding) => total + toNumber(finding.difference), 0);
      const recoverySuggested = auditFindings.reduce(
        (total, finding) => total + Math.max(toNumber(finding.difference), 0),
        0
      );

      return {
        objectionReportId: formatObjectionReportId(auditId, "Financial"),
        auditId,
        employeeName: audit.employeeName || "",
        department: audit.department || "",
        companyName: audit.companyName || "",
        branch: audit.branch || "",
        auditType: audit.auditType || "",
        totalFindings: auditFindings.length,
        amountUnderObjection,
        recoverySuggested,
        highRiskFindings: auditFindings.filter(isHighRiskFinding).length,
        highestRisk: highestRiskFromFindings(auditFindings),
        finalStatus: audit.finalStatus || highestRiskFromFindings(auditFindings),
        archivedAt: audit.archivedAt,
        createdAt: latestFindingDate || audit.createdAt,
        latestFindingDate,
        reportPath: `/financial/objection-reports/${auditId}`,
        parentReportPath: `/financial/reports/${auditId}`
      };
    })
    .filter(
      (report) =>
        report.totalFindings > 0 &&
        (report.amountUnderObjection > 0 || report.highRiskFindings > 0) &&
        (query.includeArchived === "true" || !report.archivedAt)
    );

  const filtered = filterReportRows(reports, query, [
    "objectionReportId",
    "auditId",
    "employeeName",
    "department",
    "companyName",
    "branch",
    "finalStatus",
    "highestRisk",
    "auditType"
  ]);

  return sortReportRows(filtered, query);
};

const getLegalObjectionReports = async (query = {}) => {
  const findingFilter = {
    status: "Generated",
    ...getFindingCreatedAtFilter(query)
  };

  if (query.risk) findingFilter.riskLevel = query.risk;
  if (query.category) findingFilter.category = query.category;

  const findings = await LegalFinding.find(findingFilter).sort({ createdAt: -1 }).lean();
  const auditIds = [...new Set(findings.map((finding) => finding.auditId).filter(Boolean))];
  const audits = await LegalAudit.find({ auditId: { $in: auditIds } })
    .select("auditId department companyName branch finalStatus legalAuditType responsiblePerson createdAt updatedAt")
    .lean();
  const auditMap = new Map(audits.map((audit) => [audit.auditId, audit]));
  const grouped = new Map();

  findings.forEach((finding) => {
    const group = grouped.get(finding.auditId) || [];
    group.push(finding);
    grouped.set(finding.auditId, group);
  });

  const reports = [...grouped.entries()]
    .map(([auditId, auditFindings]) => {
      const audit = auditMap.get(auditId) || {};
      const latestFindingDate = auditFindings.reduce(
        (latest, finding) => (new Date(finding.createdAt) > new Date(latest) ? finding.createdAt : latest),
        auditFindings[0]?.createdAt
      );

      return {
        objectionReportId: formatObjectionReportId(auditId, "Legal"),
        auditId,
        department: audit.department || "",
        companyName: audit.companyName || "",
        branch: audit.branch || "",
        legalAuditType: audit.legalAuditType || "",
        responsiblePerson: audit.responsiblePerson || "",
        totalFindings: auditFindings.length,
        amountUnderObjection: 0,
        recoverySuggested: 0,
        criticalIssues: auditFindings.filter(isHighRiskFinding).length,
        highRiskFindings: auditFindings.filter(isHighRiskFinding).length,
        highestRisk: highestRiskFromFindings(auditFindings),
        finalStatus: audit.finalStatus || highestRiskFromFindings(auditFindings),
        latestFindingDate,
        createdAt: latestFindingDate || audit.createdAt,
        reportPath: `/legal/objection-reports/${auditId}`,
        parentReportPath: `/legal/reports/${auditId}`
      };
    })
    .filter((report) => report.totalFindings > 0 && (report.amountUnderObjection > 0 || report.highRiskFindings > 0));

  const filtered = filterReportRows(reports, query, [
    "objectionReportId",
    "auditId",
    "department",
    "companyName",
    "branch",
    "finalStatus",
    "highestRisk",
    "legalAuditType",
    "responsiblePerson"
  ]);

  return sortReportRows(filtered, query);
};

export const getObjectionReports = asyncHandler(async (req, res) => {
  const { type = "Financial" } = req.query;
  const { page, limit } = parsePaginationQuery(req.query);
  const reports = type === "Legal" ? await getLegalObjectionReports(req.query) : await getFinancialObjectionReports(req.query);
  const data = slicePage(reports, { page, limit });

  res.json({
    success: true,
    type,
    data,
    reports: data,
    pagination: buildPagination({ page, limit, total: reports.length })
  });
});

const financialFindingPayload = (finding) => ({
  _id: finding._id,
  date: finding.createdAt,
  category: finding.category,
  issue: finding.findingType,
  claimedAmount: finding.claimedValue,
  verifiedAmount: finding.verifiedValue,
  difference: finding.difference,
  recoverySuggested: finding.recoverySuggested ?? Math.max(toNumber(finding.difference), 0),
  riskLevel: finding.riskLevel,
  severity: finding.severity || finding.riskLevel,
  objectionReason: finding.reason,
  recommendation: finding.recommendation,
  aiExplanation: finding.aiExplanation,
  policyId: finding.policyId,
  policyName: finding.policyName,
  policySnapshot: finding.policySnapshot,
  ruleCode: finding.ruleCode,
  sourceSection: finding.sourceSection,
  sourceRowId: finding.sourceRowId,
  sourceRowIndex: finding.sourceRowIndex,
  sourceMetadata: finding.sourceMetadata,
  sourceDocumentMetadata: finding.sourceDocumentMetadata,
  sourceDocument: finding.sourceDocument?.fileName || finding.sourceDocument?.documentType || "Not available",
  generatedAt: finding.generatedAt,
  status: finding.status
});

const legalFindingPayload = (finding) => ({
  _id: finding._id,
  date: finding.createdAt,
  category: finding.issueType,
  issue: finding.issueType,
  claimedAmount: finding.extractedValue,
  verifiedAmount: finding.expectedValue,
  difference: "",
  recoverySuggested: finding.recoverySuggested ?? 0,
  riskLevel: finding.riskLevel,
  severity: finding.severity || finding.riskLevel,
  objectionReason: finding.reason,
  recommendation: finding.recommendation,
  aiExplanation: finding.aiExplanation,
  policyId: finding.policyId,
  policyName: finding.policyName,
  policySnapshot: finding.policySnapshot,
  ruleCode: finding.ruleCode,
  sourceSection: finding.sourceSection,
  sourceRowId: finding.sourceRowId,
  sourceRowIndex: finding.sourceRowIndex,
  sourceMetadata: finding.sourceMetadata,
  sourceDocumentMetadata: finding.sourceDocumentMetadata,
  sourceDocument: finding.documentName || "Not available",
  generatedAt: finding.generatedAt,
  status: finding.status
});

export const getObjectionReportDetails = asyncHandler(async (req, res) => {
  const { type = "Financial" } = req.query;
  const { auditId } = req.params;

  if (type === "Legal") {
    const [audit, findings] = await Promise.all([
      LegalAudit.findOne({ auditId }).populate("createdBy", "name role").lean(),
      LegalFinding.find({ auditId, status: "Generated" }).sort({ createdAt: -1 }).lean()
    ]);

    if (!audit) {
      throw new ApiError(404, "Legal audit not found");
    }

    if (!hasObjectionForFindings(findings)) {
      throw new ApiError(404, "No objection found for this audit.");
    }

    const latestFindingDate = findings[0]?.createdAt || audit.updatedAt || audit.createdAt;
    const report = {
      objectionReportId: formatObjectionReportId(auditId, "Legal"),
      auditId,
      department: audit.department,
      companyName: audit.companyName,
      branch: audit.branch,
      totalFindings: findings.length,
      criticalIssues: findings.filter(isHighRiskFinding).length,
      highestRisk: highestRiskFromFindings(findings),
      finalStatus: audit.finalStatus,
      latestFindingDate,
      createdAt: latestFindingDate,
      parentReportPath: `/legal/reports/${auditId}`
    };

    return res.json({
      success: true,
      type,
      audit,
      report,
      summary: {
        totalFindings: findings.length,
        amountUnderObjection: 0,
        recoverySuggested: 0,
        highRiskFindings: findings.filter(isHighRiskFinding).length,
        highestRisk: report.highestRisk,
        finalStatus: audit.finalStatus
      },
      findings: findings.map(legalFindingPayload)
    });
  }

  const [audit, findings] = await Promise.all([
    FinancialAudit.findOne({ auditId }).populate("createdBy", "name role").lean(),
    FinancialFinding.find({ auditId, status: "Generated" })
      .sort({ createdAt: -1 })
      .populate("sourceDocument", "fileName documentType")
      .lean()
  ]);

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  if (!hasObjectionForFindings(findings)) {
    throw new ApiError(404, "No objection found for this audit.");
  }

  const amountUnderObjection = findings.reduce((total, finding) => total + toNumber(finding.difference), 0);
  const recoverySuggested = findings.reduce((total, finding) => total + Math.max(toNumber(finding.difference), 0), 0);
  const latestFindingDate = findings[0]?.createdAt || audit.updatedAt || audit.createdAt;
  const report = {
    objectionReportId: formatObjectionReportId(auditId, "Financial"),
    auditId,
    employeeName: audit.employeeName,
    department: audit.department,
    companyName: audit.companyName,
    branch: audit.branch,
    totalFindings: findings.length,
    amountUnderObjection,
    recoverySuggested,
    highestRisk: highestRiskFromFindings(findings),
    finalStatus: audit.finalStatus,
    latestFindingDate,
    createdAt: latestFindingDate,
    parentReportPath: `/financial/reports/${auditId}`
  };

  return res.json({
    success: true,
    type,
    audit,
    report,
    summary: {
      totalFindings: findings.length,
      amountUnderObjection,
      recoverySuggested,
      highRiskFindings: findings.filter(isHighRiskFinding).length,
      highestRisk: report.highestRisk,
      finalStatus: audit.finalStatus
    },
    findings: findings.map(financialFindingPayload)
  });
});

export const exportObjectionReport = asyncHandler(async (req, res) => {
  const { type = "Financial" } = req.query;
  const { auditId, format } = req.params;
  const normalizedFormat = String(format || "").toLowerCase();

  if (!["pdf", "excel"].includes(normalizedFormat)) {
    throw new ApiError(400, "Unsupported objection report export format");
  }

  if (type === "Legal") {
    const [audit, findings] = await Promise.all([
      LegalAudit.findOne({ auditId }).lean(),
      LegalFinding.find({ auditId, status: "Generated" }).lean()
    ]);

    if (!audit) {
      throw new ApiError(404, "Legal audit not found");
    }

    if (!hasObjectionForFindings(findings)) {
      throw new ApiError(404, "No objection found for this audit.");
    }

    return normalizedFormat === "pdf"
      ? streamLegalReportPdf(auditId, res)
      : streamLegalObjectionWorkbook(auditId, res);
  }

  const [audit, findings] = await Promise.all([
    FinancialAudit.findOne({ auditId }).lean(),
    FinancialFinding.find({ auditId, status: "Generated" }).lean()
  ]);

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  if (!hasObjectionForFindings(findings)) {
    throw new ApiError(404, "No objection found for this audit.");
  }

  return normalizedFormat === "pdf"
    ? streamFinancialReportPdf(auditId, res)
    : streamFinancialObjectionWorkbook(auditId, res);
});
