import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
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
  expenseStatementEntries: "Expense Statement Entries",
  hotelDetails: "Hotel Details",
  fuelDetails: "Fuel Details",
  tollDetails: "Toll Details",
  invoiceDetails: "Invoice Details"
};

const safeValue = (value) => {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const getRecommendation = (audit, findings) => {
  if (!findings.length) {
    return "No objectionable findings were detected. The claim may proceed with normal financial record retention.";
  }

  if (audit.finalStatus === "Insufficient Documents") {
    return "Obtain all missing supporting documents before issuing the final financial audit report.";
  }

  if (audit.finalStatus === "High Risk" || audit.riskScore >= 71) {
    return "Escalate this audit for senior review and withhold reimbursement until high-risk findings are resolved.";
  }

  return "Resolve objectionable findings, reconcile verified amounts, and retain reviewer notes with the generated report.";
};

const toNumber = (value) => Number(value || 0);

const sumRecovery = (findings = []) =>
  findings.reduce((total, finding) => total + Math.max(toNumber(finding.recoverySuggested || finding.difference), 0), 0);

const documentSummaryRows = (documents = []) =>
  documents.map((document) => ({
    fileName: document.fileName,
    documentType: document.documentType,
    ocrStatus: document.ocrStatus || document.status,
    confidence: formatPercent(document.ocrConfidence || document.extractionConfidence),
    provider: document.ocrProvider || document.modelName || document.extractionSource,
    pages: document.pageCount || document.pages?.length || 0
  }));

const findSourceRow = (documents, sectionKey, index) => {
  const sourceDocument = documents.find((document) => Array.isArray(document.extractedData?.[sectionKey]?.[index]));
  if (sourceDocument) return sourceDocument;
  return documents.find((document) => document.extractedData?.[sectionKey]?.[index]);
};

const extractedComparisonRows = (audit, documents = []) =>
  Object.entries(sectionLabels).flatMap(([sectionKey, sectionLabel]) =>
    (audit.extractedData?.[sectionKey] || []).map((row, index) => {
      const sourceDocument = findSourceRow(documents, sectionKey, index);
      const aiRow = sourceDocument?.extractedData?.[sectionKey]?.[index] || row;
      const corrected = compactJson(row);
      const aiValue = compactJson(aiRow);

      return {
        field: `${sectionLabel} row ${index + 1}`,
        aiValue,
        correctedValue: corrected,
        source: sourceDocument?.fileName || sectionLabel,
        confidence: formatPercent(sourceDocument?.extractionConfidence || sourceDocument?.ocrConfidence || 0),
        status: aiValue === corrected ? "Accepted" : "Corrected"
      };
    })
  );

const ruleComparisonRows = (findings = []) =>
  findings.length
    ? findings.map((finding) => ({
        ruleName: finding.policyName || finding.findingType,
        expected: truncateText(finding.policySnapshot?.value || finding.policySnapshot?.limitAmount || finding.verifiedValue || "Policy condition", 72),
        actual: truncateText(finding.claimedValue || finding.extractedValue || finding.reason, 72),
        result: "Fail",
        severity: finding.severity || finding.riskLevel,
        objectionAmount: currency.format(toNumber(finding.difference)),
        recoverySuggested: currency.format(toNumber(finding.recoverySuggested || finding.difference))
      }))
    : [
        {
          ruleName: "Active financial rules",
          expected: "All configured checks satisfied",
          actual: "No finding generated",
          result: "Pass",
          severity: "Low",
          objectionAmount: currency.format(0),
          recoverySuggested: currency.format(0)
        }
      ];

const objectionRows = (findings = []) =>
  findings.map((finding) => ({
    findingType: finding.findingType,
    category: finding.category,
    objectionAmount: currency.format(toNumber(finding.difference)),
    recoverySuggested: currency.format(toNumber(finding.recoverySuggested || finding.difference)),
    severity: finding.severity || finding.riskLevel,
    reason: truncateText(finding.reason || finding.aiExplanation, 110)
  }));

const recommendationRows = (findings = []) =>
  findings.map((finding) => ({
    ruleName: finding.policyName || finding.findingType,
    recommendation: truncateText(finding.recommendation || finding.aiExplanation || "Resolve the finding and retain supporting evidence.", 150),
    severity: finding.severity || finding.riskLevel
  }));

export const getFinancialReportPayload = async (auditId) => {
  const audit = await FinancialAudit.findOne({ auditId }).populate("createdBy", "name email role").lean();

  if (!audit) {
    throw new ApiError(404, "Financial audit not found");
  }

  const [documents, findings] = await Promise.all([
    FinancialDocument.find({ auditId }).sort({ createdAt: -1 }).lean(),
    FinancialFinding.find({ auditId }).sort({ createdAt: -1 }).populate("sourceDocument", "fileName documentType").lean()
  ]);

  return {
    audit,
    documents,
    findings,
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
  const rowHeight = 24;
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

export const streamFinancialReportPdf = async (auditId, res) => {
  const { audit, documents, findings, recommendation } = await getFinancialReportPayload(auditId);
  const doc = createReportPdfDocument();
  const recoverySuggested = sumRecovery(findings) || toNumber(audit.totalObjectionableAmount);
  const severity = severitySummary(findings);
  const reportTitle = "Financial Audit Report";

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${audit.auditId}-financial-report.pdf"`);

  doc.pipe(res);

  drawCoverPage({
    doc,
    title: reportTitle,
    subtitle: "Cover and audit details",
    status: audit.finalStatus || audit.status,
    details: [
      { label: "Audit ID", value: audit.auditId },
      { label: "Audit Type", value: audit.auditType },
      { label: "Date", value: formatDate(audit.updatedAt || audit.createdAt) },
      { label: "Company / Branch", value: `${audit.companyName} / ${audit.branch}` },
      { label: "Person Name", value: audit.employeeName },
      { label: "Department", value: audit.department },
      { label: "Claim Month", value: audit.claimMonth },
      { label: "Status", value: audit.status || audit.finalStatus },
      { label: "Generated By", value: audit.createdBy?.name || "System" },
      { label: "Risk Score", value: `${audit.riskScore || 0}/100` }
    ]
  });

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Amount Summary");
  drawMetricCards(doc, [
    { label: "Claimed Amount", value: currency.format(audit.totalClaimedAmount || 0) },
    { label: "Verified Amount", value: currency.format(audit.totalVerifiedAmount || 0) },
    { label: "Objection Amount", value: currency.format(audit.totalObjectionableAmount || 0), color: "#d97706" },
    { label: "Recovery Amount", value: currency.format(recoverySuggested), color: "#dc2626" }
  ]);
  drawKeyValueGrid(doc, [
    { label: "Final Status", value: audit.finalStatus },
    { label: "Risk Score", value: `${audit.riskScore || 0}/100` },
    { label: "Total Findings", value: findings.length },
    { label: "Critical / High", value: `${severity.critical} / ${severity.high}` },
    { label: "Medium / Low", value: `${severity.medium} / ${severity.low}` },
    { label: "Report Generated", value: formatDate(new Date()) }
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
    "No uploaded documents were found for this audit."
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Extracted and Corrected Data");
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
    extractedComparisonRows(audit, documents),
    "No extracted or corrected data is available for this audit.",
    { rowHeight: 44 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Rule Comparison");
  pdfTable(
    doc,
    [
      { key: "ruleName", label: "Rule name", width: 100 },
      { key: "expected", label: "Expected", width: 80 },
      { key: "actual", label: "Actual", width: 80 },
      { key: "result", label: "Pass / Fail", width: 54, badge: true },
      { key: "severity", label: "Severity", width: 58, badge: true },
      { key: "objectionAmount", label: "Objection", width: 64 },
      { key: "recoverySuggested", label: "Recovery", width: 63 }
    ],
    ruleComparisonRows(findings),
    "No rule comparison rows are available.",
    { rowHeight: 42 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Objections and Recovery");
  pdfTable(
    doc,
    [
      { key: "findingType", label: "Finding", width: 104 },
      { key: "category", label: "Category", width: 72 },
      { key: "objectionAmount", label: "Objection", width: 68 },
      { key: "recoverySuggested", label: "Recovery", width: 68 },
      { key: "severity", label: "Severity", width: 58, badge: true },
      { key: "reason", label: "Reason", width: 129 }
    ],
    objectionRows(findings),
    "No objection or recovery findings were generated for this audit.",
    { rowHeight: 44 }
  );

  doc.addPage();
  startSectionPage(doc, reportTitle, audit.auditId, "Recommendations");
  drawParagraph(doc, "Final Recommendation", recommendation);
  pdfTable(
    doc,
    [
      { key: "ruleName", label: "Finding / Rule", width: 142 },
      { key: "recommendation", label: "Recommendation", width: 279 },
      { key: "severity", label: "Severity", width: 78, badge: true }
    ],
    recommendationRows(findings),
    "No finding-specific recommendations were generated.",
    { rowHeight: 46 }
  );

  addPageFooter(doc);
  doc.end();
};

const summaryRows = (audit, findings, recommendation) => [
  { field: "Audit ID", value: audit.auditId },
  { field: "Audit Type", value: audit.auditType },
  { field: "Date", value: toExcelDate(audit.updatedAt || audit.createdAt) },
  { field: "Company", value: audit.companyName },
  { field: "Branch", value: audit.branch },
  { field: "Person Name", value: audit.employeeName },
  { field: "Department", value: audit.department },
  { field: "Claim Month", value: audit.claimMonth },
  { field: "Status", value: audit.status },
  { field: "Final Status", value: audit.finalStatus },
  { field: "Claimed Amount", value: toNumber(audit.totalClaimedAmount) },
  { field: "Verified Amount", value: toNumber(audit.totalVerifiedAmount) },
  { field: "Objection Amount", value: toNumber(audit.totalObjectionableAmount) },
  { field: "Recovery Amount", value: sumRecovery(findings) || toNumber(audit.totalObjectionableAmount) },
  { field: "Risk Score", value: toNumber(audit.riskScore) },
  { field: "Recommendation", value: recommendation }
];

const financialDocumentsRows = (documents) =>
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

const correctedRowsFromAudit = (audit) => rowsFromSectionData(audit.extractedData, "Audit corrected data");

const findingRows = (findings) =>
  findings.map((finding) => ({
    findingType: finding.findingType,
    category: finding.category,
    policyName: finding.policyName,
    ruleCode: finding.ruleCode,
    claimedValue: toNumber(finding.claimedValue),
    verifiedValue: toNumber(finding.verifiedValue),
    difference: toNumber(finding.difference),
    recoverySuggested: toNumber(finding.recoverySuggested || finding.difference),
    severity: finding.severity || finding.riskLevel,
    reason: finding.reason,
    aiExplanation: finding.aiExplanation,
    recommendation: finding.recommendation,
    sourceSection: finding.sourceSection,
    sourceRowId: finding.sourceRowId,
    generatedAt: finding.generatedAt,
    status: finding.status
  }));

const recoveryRows = (findings) =>
  findings.map((finding) => ({
    findingType: finding.findingType,
    category: finding.category,
    objectionAmount: toNumber(finding.difference),
    recoverySuggested: toNumber(finding.recoverySuggested || finding.difference),
    recoveryReason: finding.recommendation || finding.reason,
    severity: finding.severity || finding.riskLevel,
    status: finding.status
  }));

const evidenceRows = (findings) =>
  findings.map((finding) => ({
    findingType: finding.findingType,
    sourceSection: finding.sourceSection,
    sourceRowId: finding.sourceRowId,
    sourceDocument: finding.sourceDocument?.fileName || finding.sourceDocumentMetadata?.fileName,
    sourceMetadata: workbookJson(finding.sourceMetadata || finding.sourceDocumentMetadata || {}),
    policySnapshot: workbookJson(finding.policySnapshot || {})
  }));

const buildFinancialWorkbook = ({ audit, documents, findings, recommendation }, objectionOnly = false) => {
  const workbook = createWorkbook({
    title: objectionOnly ? `${audit.auditId} Financial Objection Workbook` : `${audit.auditId} Financial Workbook`,
    subject: "Financial audit report"
  });

  if (objectionOnly) {
    addWorksheet(
      workbook,
      "Objection Summary",
      [
        { header: "Field", key: "field", width: 28 },
        { header: "Value", key: "value", width: 36 }
      ],
      summaryRows(audit, findings, recommendation)
    );
  } else {
    addWorksheet(
      workbook,
      "Summary",
      [
        { header: "Field", key: "field", width: 28 },
        { header: "Value", key: "value", width: 42 }
      ],
      summaryRows(audit, findings, recommendation)
    );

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
      financialDocumentsRows(documents)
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
      correctedRowsFromAudit(audit)
    );

    addWorksheet(
      workbook,
      "Rule Comparison",
      [
        { header: "Rule Name", key: "ruleName", width: 28 },
        { header: "Expected", key: "expected", width: 24 },
        { header: "Actual", key: "actual", width: 24 },
        { header: "Pass / Fail", key: "result", width: 12 },
        { header: "Severity", key: "severity", width: 12 },
        { header: "Objection Amount", key: "objectionAmount", type: "currency", total: true, width: 18 },
        { header: "Recovery Suggested", key: "recoverySuggested", type: "currency", total: true, width: 18 }
      ],
      ruleComparisonRows(findings).map((row) => ({
        ...row,
        objectionAmount: toNumber(String(row.objectionAmount).replace(/[^0-9.-]/g, "")),
        recoverySuggested: toNumber(String(row.recoverySuggested).replace(/[^0-9.-]/g, ""))
      }))
    );
  }

  addWorksheet(
    workbook,
    "Findings",
    [
      { header: "Finding Type", key: "findingType", width: 28 },
      { header: "Category", key: "category", width: 18 },
      { header: "Policy Name", key: "policyName", width: 28 },
      { header: "Rule Code", key: "ruleCode", width: 18 },
      { header: "Claimed", key: "claimedValue", type: "currency", total: true, width: 14 },
      { header: "Verified", key: "verifiedValue", type: "currency", total: true, width: 14 },
      { header: "Difference", key: "difference", type: "currency", total: true, width: 14 },
      { header: "Recovery", key: "recoverySuggested", type: "currency", total: true, width: 14 },
      { header: "Severity", key: "severity", width: 12 },
      { header: "Reason", key: "reason", width: 44 },
      { header: "AI Explanation", key: "aiExplanation", width: 44 },
      { header: "Recommendation", key: "recommendation", width: 44 },
      { header: "Source Section", key: "sourceSection", width: 20 },
      { header: "Source Row ID", key: "sourceRowId", width: 20 },
      { header: "Generated At", key: "generatedAt", type: "date", width: 16 },
      { header: "Status", key: "status", width: 14 }
    ],
    findingRows(findings)
  );

  addWorksheet(
    workbook,
    "Recovery",
    [
      { header: "Finding Type", key: "findingType", width: 28 },
      { header: "Category", key: "category", width: 18 },
      { header: "Objection Amount", key: "objectionAmount", type: "currency", total: true, width: 18 },
      { header: "Recovery Suggested", key: "recoverySuggested", type: "currency", total: true, width: 18 },
      { header: "Recovery Reason", key: "recoveryReason", width: 55 },
      { header: "Severity", key: "severity", width: 12 },
      { header: "Status", key: "status", width: 14 }
    ],
    recoveryRows(findings)
  );

  if (objectionOnly) {
    addWorksheet(
      workbook,
      "Evidence",
      [
        { header: "Finding Type", key: "findingType", width: 28 },
        { header: "Source Section", key: "sourceSection", width: 22 },
        { header: "Source Row ID", key: "sourceRowId", width: 20 },
        { header: "Source Document", key: "sourceDocument", width: 30 },
        { header: "Source Metadata", key: "sourceMetadata", width: 60 },
        { header: "Policy Snapshot", key: "policySnapshot", width: 60 }
      ],
      evidenceRows(findings)
    );
  }

  return workbook;
};

export const streamFinancialReportExcel = async (auditId, res) => {
  const payload = await getFinancialReportPayload(auditId);
  const workbook = buildFinancialWorkbook(payload);
  await streamWorkbook(workbook, res, `${payload.audit.auditId}-financial-report.xlsx`);
};

export const streamFinancialObjectionWorkbook = async (auditId, res) => {
  const payload = await getFinancialReportPayload(auditId);
  const workbook = buildFinancialWorkbook(payload, true);
  await streamWorkbook(workbook, res, `${payload.audit.auditId}-financial-objection-report.xlsx`);
};
