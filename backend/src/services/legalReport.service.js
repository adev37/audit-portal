import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { ApiError } from "../utils/apiError.js";
import {
  addPageFooter,
  compactJson,
  createReportPdfDocument,
  drawCoverPage,
  drawKeyValueGrid,
  drawMetricCards,
  drawParagraph,
  drawTable as pdfTable,
  formatDate,
  formatPercent,
  severitySummary,
  startSectionPage,
  truncateText
} from "./reportPdfLayout.service.js";
import {
  addWorksheet,
  compactJson as workbookJson,
  createWorkbook,
  streamWorkbook,
  toExcelDate
} from "./reportWorkbook.service.js";

const amountFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const currency = {
  format: (value) => `INR ${amountFormatter.format(Number(value || 0))}`
};

const sectionLabels = {
  contractDetails: "Contract Details",
  clauseReview: "Clause Review",
  licenseDetails: "License Details",
  complianceDetails: "Compliance Details",
  litigationNotice: "Litigation / Notice"
};

const safeValue = (value) => {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const normalize = (value) => String(value || "").trim().toLowerCase();

const isYes = (value) => normalize(value) === "yes" || value === true;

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

const getRecommendation = (audit, findings) => {
  if (!findings.length) {
    return "No legal objections are recorded. Retain reviewed documents with the generated legal audit report.";
  }

  if (audit.finalStatus === "Insufficient Documents") {
    return "Collect missing legal documents and execution evidence before relying on this audit outcome.";
  }

  if (audit.finalStatus === "High Risk" || audit.riskScore >= 71) {
    return "Escalate to legal leadership and resolve high-risk obligations before relying on the report.";
  }

  return "Resolve listed legal objections, update compliance trackers, and retain remediation evidence with the report.";
};

const getExtractedData = (audit) => ({
  contractDetails: [],
  clauseReview: [],
  licenseDetails: [],
  complianceDetails: [],
  litigationNotice: [],
  ...(audit.extractedData || {})
});

const getMissingClauses = (extractedData) =>
  (extractedData.clauseReview || []).flatMap((row, index) => {
    const checks = [
      ["Penalty Clause", "penaltyClausePresent"],
      ["Termination Clause", "terminationClausePresent"],
      ["Data Privacy Clause", "dataPrivacyClausePresent"]
    ];

    return checks
      .filter(([, field]) => !isYes(row[field]))
      .map(([clause, field]) => ({
        source: `Clause review row ${index + 1}`,
        clause,
        extractedValue: row[field] || "No",
        expectedValue: "Yes"
      }));
  });

const getExpiringLicenses = (extractedData) =>
  (extractedData.licenseDetails || [])
    .map((license, index) => {
      const remainingDays = daysUntil(license.expiryDate);
      return {
        licenseNumber: license.licenseNumber || `License row ${index + 1}`,
        issuingAuthority: license.issuingAuthority,
        expiryDate: license.expiryDate,
        remainingDays,
        status: remainingDays === null ? "Not available" : remainingDays < 0 ? "Expired" : "Expiring"
      };
    })
    .filter((license) => license.remainingDays !== null && license.remainingDays <= 30);

const getComplianceSummaryRows = (findings) => [
  { metric: "Generated Findings", value: findings.length },
  { metric: "High Risk Findings", value: findings.filter((finding) => finding.riskLevel === "High").length },
  { metric: "Medium Risk Findings", value: findings.filter((finding) => finding.riskLevel === "Medium").length },
  { metric: "Low Risk Findings", value: findings.filter((finding) => finding.riskLevel === "Low").length },
  {
    metric: "Missing Clause Findings",
    value: findings.filter((finding) => normalize(finding.issueType).includes("clause")).length
  },
  {
    metric: "Expiry Findings",
    value: findings.filter((finding) => normalize(finding.issueType).includes("expiry")).length
  }
];

const toNumber = (value) => Number(value || 0);

const sumPenaltyExposure = (findings = []) => findings.reduce((total, finding) => total + Math.max(toNumber(finding.recoverySuggested), 0), 0);

const documentSummaryRows = (documents = []) =>
  documents.map((document) => ({
    fileName: document.fileName,
    documentType: document.documentType,
    ocrStatus: document.ocrStatus || document.status,
    confidence: formatPercent(document.ocrConfidence || document.extractionConfidence),
    provider: document.ocrProvider || document.modelName || document.extractionSource,
    pages: document.pageCount || document.pages?.length || 0
  }));

const findSourceRow = (documents, sectionKey, index) =>
  documents.find((document) => document.extractedData?.[sectionKey]?.[index]);

const extractedComparisonRows = (extractedData, documents = []) =>
  Object.entries(sectionLabels).flatMap(([sectionKey, sectionLabel]) =>
    (extractedData?.[sectionKey] || []).map((row, index) => {
      const sourceDocument = findSourceRow(documents, sectionKey, index);
      const aiRow = sourceDocument?.extractedData?.[sectionKey]?.[index] || row;
      const aiValue = compactJson(aiRow);
      const correctedValue = compactJson(row);

      return {
        field: `${sectionLabel} row ${index + 1}`,
        aiValue,
        correctedValue,
        source: sourceDocument?.fileName || sectionLabel,
        confidence: formatPercent(sourceDocument?.extractionConfidence || sourceDocument?.ocrConfidence || 0),
        status: aiValue === correctedValue ? "Accepted" : "Corrected"
      };
    })
  );

const ruleComparisonRows = (findings = []) =>
  findings.length
    ? findings.map((finding) => ({
        ruleName: finding.policyName || finding.issueType,
        expected: truncateText(finding.expectedValue || finding.policySnapshot?.value || "Legal rule condition", 72),
        actual: truncateText(finding.extractedValue || finding.reason, 72),
        result: "Fail",
        severity: finding.severity || finding.riskLevel,
        issue: truncateText(finding.reason || finding.aiExplanation, 84),
        penaltyExposure: toNumber(finding.recoverySuggested) ? currency.format(finding.recoverySuggested) : "Not available"
      }))
    : [
        {
          ruleName: "Active legal rules",
          expected: "All configured checks satisfied",
          actual: "No issue generated",
          result: "Pass",
          severity: "Low",
          issue: "No legal issue generated",
          penaltyExposure: "Not available"
        }
      ];

const legalIssueRows = (findings = []) =>
  findings.map((finding) => ({
    issueType: finding.issueType,
    documentName: finding.documentName || finding.sourceSection,
    expectedValue: finding.expectedValue,
    extractedValue: finding.extractedValue,
    severity: finding.severity || finding.riskLevel,
    penaltyExposure: toNumber(finding.recoverySuggested) ? currency.format(finding.recoverySuggested) : "Not available",
    reason: truncateText(finding.reason || finding.aiExplanation, 105)
  }));

const recommendationRows = (findings = []) =>
  findings.map((finding) => ({
    issueType: finding.issueType,
    recommendation: truncateText(finding.recommendation || finding.aiExplanation || "Resolve the issue and retain remediation evidence.", 150),
    severity: finding.severity || finding.riskLevel
  }));

export const getLegalReportPayload = async (auditId) => {
  const audit = await LegalAudit.findOne({ auditId }).populate("createdBy", "name email role").lean();

  if (!audit) {
    throw new ApiError(404, "Legal audit not found");
  }

  const [documents, findings] = await Promise.all([
    LegalDocument.find({ auditId }).sort({ createdAt: -1 }).lean(),
    LegalFinding.find({ auditId }).sort({ createdAt: -1 }).lean()
  ]);

  const extractedData = getExtractedData(audit);
  const missingClauses = getMissingClauses(extractedData);
  const expiringLicenses = getExpiringLicenses(extractedData);

  return {
    audit,
    documents,
    findings,
    extractedData,
    missingClauses,
    expiringLicenses,
    complianceSummary: getComplianceSummaryRows(findings),
    recommendation: getRecommendation(audit, findings)
  };
};

const writeKeyValue = (doc, label, value, x, y, width = 240) => {
  doc.fontSize(8).fillColor("#64748b").text(label.toUpperCase(), x, y, { width });
  doc.fontSize(10).fillColor("#0f172a").text(safeValue(value), x, y + 12, { width });
};

const ensureSpace = (doc, needed = 80) => {
  if (doc.y + needed > doc.page.height - 72) {
    doc.addPage();
  }
};

const sectionTitle = (doc, title) => {
  ensureSpace(doc, 60);
  doc.moveDown(1.1);
  doc.fontSize(13).fillColor("#0f172a").text(title);
  doc.moveDown(0.35);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor("#e2e8f0").stroke();
  doc.moveDown(0.6);
};

const drawTable = (doc, columns, rows, emptyMessage) => {
  if (!rows.length) {
    doc.fontSize(10).fillColor("#64748b").text(emptyMessage);
    return;
  }

  const startX = 48;
  const rowHeight = 26;
  let y = doc.y;

  doc.rect(startX, y, 499, rowHeight).fill("#f8fafc");
  let x = startX;
  columns.forEach((column) => {
    doc.fontSize(8).fillColor("#475569").text(column.label.toUpperCase(), x + 6, y + 8, {
      width: column.width - 8
    });
    x += column.width;
  });
  y += rowHeight;

  rows.forEach((row) => {
    if (y + rowHeight > doc.page.height - 72) {
      doc.addPage();
      y = 72;
    }

    doc.rect(startX, y, 499, rowHeight).strokeColor("#e2e8f0").stroke();
    x = startX;
    columns.forEach((column) => {
      doc.fontSize(8).fillColor("#0f172a").text(safeValue(row[column.key]), x + 6, y + 7, {
        width: column.width - 8,
        height: rowHeight - 8,
        ellipsis: true
      });
      x += column.width;
    });
    y += rowHeight;
  });

  doc.y = y + 6;
};

const addFooter = (doc) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.fontSize(8).fillColor("#94a3b8");
    doc.text("AI Audit Report Generator", 48, doc.page.height - 42, { width: 240 });
    doc.text(`Page ${i + 1} of ${range.count}`, 400, doc.page.height - 42, {
      width: 147,
      align: "right"
    });
  }
};

export const streamLegalReportPdf = async (auditId, res) => {
  const {
    audit,
    documents,
    findings,
    extractedData,
    missingClauses,
    expiringLicenses,
    complianceSummary,
    recommendation
  } = await getLegalReportPayload(auditId);
  const doc = createReportPdfDocument();
  const reportTitle = "Legal Audit Report";
  const severity = severitySummary(findings);
  const penaltyExposure = sumPenaltyExposure(findings);
  const expiredItems = expiringLicenses.filter((license) => license.status === "Expired").length;
  const highRiskIssues = findings.filter((finding) => ["High", "Critical"].includes(finding.severity || finding.riskLevel)).length;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${audit.auditId}-legal-report.pdf"`);

  doc.pipe(res);

  drawCoverPage({
    doc,
    title: reportTitle,
    subtitle: "Cover and legal audit details",
    status: audit.finalStatus || audit.status,
    details: [
      { label: "Audit ID", value: audit.auditId },
      { label: "Legal Audit Type", value: audit.legalAuditType },
      { label: "Date", value: formatDate(audit.updatedAt || audit.createdAt) },
      { label: "Company / Branch", value: `${audit.companyName} / ${audit.branch}` },
      { label: "Responsible Person / Party", value: audit.responsiblePerson },
      { label: "Department", value: audit.department },
      { label: "Period", value: audit.period },
      { label: "Status", value: audit.status || audit.finalStatus },
      { label: "Generated By", value: audit.createdBy?.name || "System" },
      { label: "Risk Score", value: `${audit.riskScore || 0}/100` }
    ]
  });

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Legal Summary");
  drawMetricCards(doc, [
    { label: "Documents Reviewed", value: documents.length },
    { label: "Open Issues", value: findings.length, color: "#d97706" },
    { label: "High Risk Issues", value: highRiskIssues, color: "#dc2626" },
    { label: "Expired Items", value: expiredItems, color: "#dc2626" },
    { label: "Missing Clauses", value: missingClauses.length },
    { label: "Penalty Exposure", value: penaltyExposure ? currency.format(penaltyExposure) : "Not available" }
  ], 3);
  drawKeyValueGrid(doc, [
    { label: "Final Status", value: audit.finalStatus },
    { label: "Critical / High", value: `${severity.critical} / ${severity.high}` },
    { label: "Medium / Low", value: `${severity.medium} / ${severity.low}` },
    { label: "Compliance Summary", value: `${complianceSummary.length} metrics` }
  ]);

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Documents and OCR Summary");
  pdfTable(
    doc,
    [
      { key: "fileName", label: "File name", width: 150 },
      { key: "documentType", label: "Document type", width: 105 },
      { key: "ocrStatus", label: "OCR status", width: 78, badge: true },
      { key: "confidence", label: "Confidence", width: 74 },
      { key: "provider", label: "Provider", width: 62 },
      { key: "pages", label: "Pages", width: 30 }
    ],
    documentSummaryRows(documents),
    "No uploaded legal documents were found for this audit."
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Extracted and Corrected Legal Data");
  pdfTable(
    doc,
    [
      { key: "field", label: "Field / Category", width: 95 },
      { key: "aiValue", label: "OCR / AI value", width: 112 },
      { key: "correctedValue", label: "Corrected value", width: 112 },
      { key: "source", label: "Source", width: 70 },
      { key: "confidence", label: "Confidence", width: 55 },
      { key: "status", label: "Status", width: 55, badge: true }
    ],
    extractedComparisonRows(extractedData, documents),
    "No extracted or corrected legal data is available for this audit.",
    { rowHeight: 44 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Rule Comparison");
  pdfTable(
    doc,
    [
      { key: "ruleName", label: "Rule name", width: 112 },
      { key: "expected", label: "Expected", width: 84 },
      { key: "actual", label: "Actual", width: 84 },
      { key: "result", label: "Pass / Fail", width: 54, badge: true },
      { key: "severity", label: "Severity", width: 58, badge: true },
      { key: "issue", label: "Issue", width: 107 }
    ],
    ruleComparisonRows(findings),
    "No legal rule comparison rows are available.",
    { rowHeight: 42 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Legal Issues and Penalty Exposure");
  pdfTable(
    doc,
    [
      { key: "issueType", label: "Issue", width: 90 },
      { key: "documentName", label: "Document", width: 70 },
      { key: "expectedValue", label: "Expected", width: 60 },
      { key: "extractedValue", label: "Actual", width: 60 },
      { key: "severity", label: "Severity", width: 58, badge: true },
      { key: "penaltyExposure", label: "Exposure", width: 70 },
      { key: "reason", label: "Reason", width: 91 }
    ],
    legalIssueRows(findings),
    "No legal issue or penalty exposure was generated for this audit.",
    { rowHeight: 44 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Recommendations");
  drawParagraph(doc, "Final Recommendation", recommendation);
  pdfTable(
    doc,
    [
      { key: "issueType", label: "Issue / Rule", width: 142 },
      { key: "recommendation", label: "Recommendation", width: 279 },
      { key: "severity", label: "Severity", width: 78, badge: true }
    ],
    recommendationRows(findings),
    "No issue-specific recommendations were generated.",
    { rowHeight: 46 }
  );

  addPageFooter(doc);
  doc.end();
};

const summaryRows = ({ audit, documents, findings, missingClauses, expiringLicenses, recommendation }) => [
  { field: "Audit ID", value: audit.auditId },
  { field: "Legal Audit Type", value: audit.legalAuditType },
  { field: "Date", value: toExcelDate(audit.updatedAt || audit.createdAt) },
  { field: "Company", value: audit.companyName },
  { field: "Branch", value: audit.branch },
  { field: "Responsible Person / Party", value: audit.responsiblePerson },
  { field: "Department", value: audit.department },
  { field: "Period", value: audit.period },
  { field: "Status", value: audit.status },
  { field: "Final Status", value: audit.finalStatus },
  { field: "Documents Reviewed", value: documents.length },
  { field: "Open Issues", value: findings.length },
  { field: "High Risk Issues", value: findings.filter((finding) => ["High", "Critical"].includes(finding.severity || finding.riskLevel)).length },
  { field: "Expired Items", value: expiringLicenses.filter((license) => license.status === "Expired").length },
  { field: "Missing Clauses", value: missingClauses.length },
  { field: "Penalty Exposure", value: sumPenaltyExposure(findings) },
  { field: "Risk Score", value: toNumber(audit.riskScore) },
  { field: "Recommendation", value: recommendation }
];

const legalDocumentsRows = (documents) =>
  documents.map((document) => ({
    fileName: document.fileName,
    documentType: document.documentType,
    mimeType: document.mimeType,
    sizeKb: Math.round((document.size || 0) / 1024),
    ocrStatus: document.ocrStatus || document.status,
    ocrConfidence: document.ocrConfidence || 0,
    extractionSource: document.extractionSource,
    extractionConfidence: document.extractionConfidence || 0,
    provider: document.ocrProvider || document.modelName,
    processedAt: document.processedAt || document.updatedAt
  }));

const rowsFromSectionData = (source, sourceName) =>
  Object.entries(sectionLabels).flatMap(([sectionKey, sectionLabel]) =>
    (source?.[sectionKey] || []).map((row, index) => ({
      section: sectionLabel,
      rowNumber: index + 1,
      source: sourceName,
      data: workbookJson(row)
    }))
  );

const extractedRowsFromDocuments = (documents) =>
  documents.flatMap((document) =>
    rowsFromSectionData(document.extractedData, document.fileName).map((row) => ({
      ...row,
      confidence: document.extractionConfidence || document.ocrConfidence || 0,
      provider: document.modelName || document.ocrProvider || document.extractionSource
    }))
  );

const correctedRowsFromAudit = (extractedData) => rowsFromSectionData(extractedData, "Audit corrected data");

const issueRows = (findings) =>
  findings.map((finding) => ({
    issueType: finding.issueType,
    documentName: finding.documentName,
    policyName: finding.policyName,
    ruleCode: finding.ruleCode,
    extractedValue: finding.extractedValue,
    expectedValue: finding.expectedValue,
    severity: finding.severity || finding.riskLevel,
    penaltyExposure: toNumber(finding.recoverySuggested),
    reason: finding.reason,
    aiExplanation: finding.aiExplanation,
    recommendation: finding.recommendation,
    sourceSection: finding.sourceSection,
    sourceRowId: finding.sourceRowId,
    generatedAt: finding.generatedAt,
    status: finding.status
  }));

const evidenceRows = (findings) =>
  findings.map((finding) => ({
    issueType: finding.issueType,
    sourceSection: finding.sourceSection,
    sourceRowId: finding.sourceRowId,
    sourceMetadata: workbookJson(finding.sourceMetadata || finding.sourceDocumentMetadata || {}),
    policySnapshot: workbookJson(finding.policySnapshot || {})
  }));

const buildLegalWorkbook = (payload, objectionOnly = false) => {
  const { audit, documents, findings, extractedData, missingClauses, expiringLicenses, complianceSummary, recommendation } = payload;
  const workbook = createWorkbook({
    title: objectionOnly ? `${audit.auditId} Legal Objection Workbook` : `${audit.auditId} Legal Workbook`,
    subject: "Legal audit report"
  });

  addWorksheet(
    workbook,
    objectionOnly ? "Objection Summary" : "Summary",
    [
      { header: "Field", key: "field", width: 30 },
      { header: "Value", key: "value", width: 42 }
    ],
    summaryRows({ audit, documents, findings, missingClauses, expiringLicenses, recommendation })
  );

  if (!objectionOnly) {
    addWorksheet(
      workbook,
      "Documents",
      [
        { header: "File Name", key: "fileName", width: 30 },
        { header: "Document Type", key: "documentType", width: 22 },
        { header: "Mime Type", key: "mimeType", width: 24 },
        { header: "Size KB", key: "sizeKb", width: 12 },
        { header: "OCR Status", key: "ocrStatus", width: 16 },
        { header: "OCR Confidence", key: "ocrConfidence", width: 16 },
        { header: "Extraction Source", key: "extractionSource", width: 18 },
        { header: "Extraction Confidence", key: "extractionConfidence", width: 20 },
        { header: "Provider / Model", key: "provider", width: 22 },
        { header: "Processed At", key: "processedAt", type: "date", width: 16 }
      ],
      legalDocumentsRows(documents)
    );

    addWorksheet(
      workbook,
      "Extracted Data",
      [
        { header: "Section", key: "section", width: 24 },
        { header: "Row", key: "rowNumber", width: 8 },
        { header: "Source", key: "source", width: 26 },
        { header: "Confidence", key: "confidence", width: 14 },
        { header: "Provider", key: "provider", width: 22 },
        { header: "OCR / AI Data", key: "data", width: 60 }
      ],
      extractedRowsFromDocuments(documents)
    );

    addWorksheet(
      workbook,
      "Corrected Data",
      [
        { header: "Section", key: "section", width: 24 },
        { header: "Row", key: "rowNumber", width: 8 },
        { header: "Source", key: "source", width: 24 },
        { header: "Corrected Data", key: "data", width: 80 }
      ],
      correctedRowsFromAudit(extractedData)
    );

    addWorksheet(
      workbook,
      "Rule Comparison",
      [
        { header: "Rule Name", key: "ruleName", width: 30 },
        { header: "Expected", key: "expected", width: 26 },
        { header: "Actual", key: "actual", width: 26 },
        { header: "Pass / Fail", key: "result", width: 12 },
        { header: "Severity", key: "severity", width: 12 },
        { header: "Issue", key: "issue", width: 42 },
        { header: "Penalty Exposure", key: "penaltyExposure", type: "currency", total: true, width: 18 }
      ],
      ruleComparisonRows(findings).map((row) => ({
        ...row,
        penaltyExposure: toNumber(String(row.penaltyExposure).replace(/[^0-9.-]/g, ""))
      }))
    );
  }

  addWorksheet(
    workbook,
    objectionOnly ? "Findings" : "Legal Issues",
    [
      { header: "Issue Type", key: "issueType", width: 30 },
      { header: "Document", key: "documentName", width: 28 },
      { header: "Policy Name", key: "policyName", width: 28 },
      { header: "Rule Code", key: "ruleCode", width: 18 },
      { header: "Extracted", key: "extractedValue", width: 24 },
      { header: "Expected", key: "expectedValue", width: 24 },
      { header: "Severity", key: "severity", width: 12 },
      { header: "Penalty Exposure", key: "penaltyExposure", type: "currency", total: true, width: 18 },
      { header: "Reason", key: "reason", width: 44 },
      { header: "AI Explanation", key: "aiExplanation", width: 44 },
      { header: "Recommendation", key: "recommendation", width: 44 },
      { header: "Source Section", key: "sourceSection", width: 20 },
      { header: "Source Row ID", key: "sourceRowId", width: 20 },
      { header: "Generated At", key: "generatedAt", type: "date", width: 16 },
      { header: "Status", key: "status", width: 14 }
    ],
    issueRows(findings)
  );

  if (objectionOnly) {
    addWorksheet(
      workbook,
      "Recovery",
      [
        { header: "Issue Type", key: "issueType", width: 30 },
        { header: "Document", key: "documentName", width: 28 },
        { header: "Penalty Exposure", key: "penaltyExposure", type: "currency", total: true, width: 18 },
        { header: "Recommendation", key: "recommendation", width: 55 },
        { header: "Severity", key: "severity", width: 12 },
        { header: "Status", key: "status", width: 14 }
      ],
      issueRows(findings)
    );

    addWorksheet(
      workbook,
      "Evidence",
      [
        { header: "Issue Type", key: "issueType", width: 30 },
        { header: "Source Section", key: "sourceSection", width: 22 },
        { header: "Source Row ID", key: "sourceRowId", width: 20 },
        { header: "Source Metadata", key: "sourceMetadata", width: 60 },
        { header: "Policy Snapshot", key: "policySnapshot", width: 60 }
      ],
      evidenceRows(findings)
    );
  }

  return workbook;
};

export const streamLegalReportExcel = async (auditId, res) => {
  const payload = await getLegalReportPayload(auditId);
  const workbook = buildLegalWorkbook(payload);
  await streamWorkbook(workbook, res, `${payload.audit.auditId}-legal-report.xlsx`);
};

export const streamLegalObjectionWorkbook = async (auditId, res) => {
  const payload = await getLegalReportPayload(auditId);
  const workbook = buildLegalWorkbook(payload, true);
  await streamWorkbook(workbook, res, `${payload.audit.auditId}-legal-objection-report.xlsx`);
};
