import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bot,
  Building2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileSearch,
  FileText,
  Gavel,
  Loader2,
  PlayCircle,
  Plus,
  RefreshCcw,
  Save,
  Trash2
} from "lucide-react";
import { Badge } from "../components/Badge";
import { DocumentDownloadButton } from "../components/documents/DocumentDownloadButton";
import { DocumentProcessingActions } from "../components/documents/DocumentProcessingActions";
import { DocumentExtractionActions } from "../components/documents/DocumentExtractionActions";
import { DocumentPreview } from "../components/documents/DocumentPreview";
import { PageHeader } from "../components/PageHeader";
import { api } from "../services/api";
import { isReviewCompleteStatus } from "../utils/auditStatus";
import { downloadFile } from "../utils/downloadFile";

const DetailItem = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <p className="mt-1 text-sm font-semibold text-slate-900">{value === 0 ? "0" : value || "Not available"}</p>
  </div>
);

const SummaryItem = ({ label, value, badge = false }) => (
  <div className="rounded-md bg-slate-50 px-3 py-3">
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <div className="mt-1">
      {badge ? <Badge>{value || "Not available"}</Badge> : <p className="text-sm font-semibold text-slate-950">{value === 0 ? "0" : value || "Not available"}</p>}
    </div>
  </div>
);

const KpiCard = ({ label, value, helper, icon: Icon }) => (
  <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
      <Icon size={19} />
    </div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    <p className="mt-1 min-h-5 text-sm text-slate-500">{helper}</p>
  </article>
);

const valueText = (value) => {
  if (value === null || value === undefined || value === "") return "Not available";
  return String(value);
};

const formatBytes = (bytes) => {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const formatDateTime = (value) => {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
};

const yesNoOptions = ["Yes", "No"];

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

const isYes = (value) => String(value || "").trim().toLowerCase() === "yes" || value === true;

const confidenceText = (value) => {
  if (value === "" || value === undefined || value === null) return "Not available";
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number <= 1 ? `${Math.round(number * 100)}%` : `${Math.round(number)}%`;
};

const documentWarnings = (document) => [
  ...(Array.isArray(document?.ocrWarnings) ? document.ocrWarnings : []),
  ...(document?.processingError ? [document.processingError] : []),
  ...(Array.isArray(document?.pages) ? document.pages.map((page) => page.error).filter(Boolean) : [])
];

const emptyLegalExtractedData = {
  contractDetails: [],
  clauseReview: [],
  licenseDetails: [],
  complianceDetails: [],
  litigationNotice: []
};

const auditTabs = ["Documents", "OCR Extracted Data", "Manual Correction", "Rule Comparison", "Final Report"];

const sourceLabels = {
  OCR: "OCR",
  AI: "AI",
  Fallback: "Fallback Parser",
  Manual: "Manual",
  Corrected: "Manually Corrected"
};

const normalizeRowMetadata = (row, fallbackSourceType = "OCR") => ({
  sourceType: row?.sourceType || fallbackSourceType,
  sourceDocumentId: row?.sourceDocumentId || "",
  sourcePage: row?.sourcePage || "",
  confidence: row?.confidence ?? "",
  ...(row || {})
});

const sourceLabel = (row) => sourceLabels[row?.sourceType] || sourceLabels.OCR;

const legalSectionConfig = [
  {
    key: "contractDetails",
    title: "Contract Details",
    description: "Capture contract parties, dates, value, jurisdiction, and execution evidence.",
    emptyRow: {
      partyNames: "",
      contractDate: "",
      expiryDate: "",
      renewalDate: "",
      contractAmount: "",
      jurisdiction: "",
      signatureFound: "No",
      stampFound: "No"
    },
    fields: [
      { name: "partyNames", label: "Party Names" },
      { name: "contractDate", label: "Contract Date", type: "date" },
      { name: "expiryDate", label: "Expiry Date", type: "date" },
      { name: "renewalDate", label: "Renewal Date", type: "date" },
      { name: "contractAmount", label: "Contract Amount", type: "number" },
      { name: "jurisdiction", label: "Jurisdiction" },
      { name: "signatureFound", label: "Signature Found", type: "select", options: yesNoOptions },
      { name: "stampFound", label: "Stamp Found", type: "select", options: yesNoOptions }
    ]
  },
  {
    key: "clauseReview",
    title: "Clause Review",
    description: "Track presence of key contractual clauses.",
    emptyRow: {
      penaltyClausePresent: "No",
      terminationClausePresent: "No",
      confidentialityClausePresent: "No",
      dataPrivacyClausePresent: "No",
      disputeResolutionClausePresent: "No"
    },
    fields: [
      { name: "penaltyClausePresent", label: "Penalty Clause", type: "select", options: yesNoOptions },
      { name: "terminationClausePresent", label: "Termination Clause", type: "select", options: yesNoOptions },
      { name: "confidentialityClausePresent", label: "Confidentiality Clause", type: "select", options: yesNoOptions },
      { name: "dataPrivacyClausePresent", label: "Data Privacy Clause", type: "select", options: yesNoOptions },
      { name: "disputeResolutionClausePresent", label: "Dispute Resolution Clause", type: "select", options: yesNoOptions }
    ]
  },
  {
    key: "licenseDetails",
    title: "License Details",
    description: "Record license number, validity, issuing authority, and renewal need.",
    emptyRow: {
      licenseNumber: "",
      issueDate: "",
      expiryDate: "",
      issuingAuthority: "",
      renewalRequired: "No"
    },
    fields: [
      { name: "licenseNumber", label: "License Number" },
      { name: "issueDate", label: "Issue Date", type: "date" },
      { name: "expiryDate", label: "Expiry Date", type: "date" },
      { name: "issuingAuthority", label: "Issuing Authority" },
      { name: "renewalRequired", label: "Renewal Required", type: "select", options: yesNoOptions }
    ]
  },
  {
    key: "complianceDetails",
    title: "Compliance Details",
    description: "Track compliance proof, due dates, and completion status.",
    emptyRow: {
      complianceName: "",
      dueDate: "",
      completionDate: "",
      proofAvailable: "No",
      status: ""
    },
    fields: [
      { name: "complianceName", label: "Compliance Name" },
      { name: "dueDate", label: "Due Date", type: "date" },
      { name: "completionDate", label: "Completion Date", type: "date" },
      { name: "proofAvailable", label: "Proof Available", type: "select", options: yesNoOptions },
      { name: "status", label: "Status" }
    ]
  },
  {
    key: "litigationNotice",
    title: "Litigation / Notice",
    description: "Capture case, notice, hearing and lawyer tracking details.",
    emptyRow: {
      caseNumber: "",
      courtName: "",
      noticeDate: "",
      nextHearingDate: "",
      lawyerName: "",
      currentStatus: ""
    },
    fields: [
      { name: "caseNumber", label: "Case Number" },
      { name: "courtName", label: "Court Name" },
      { name: "noticeDate", label: "Notice Date", type: "date" },
      { name: "nextHearingDate", label: "Next Hearing Date", type: "date" },
      { name: "lawyerName", label: "Lawyer Name" },
      { name: "currentStatus", label: "Current Status" }
    ]
  }
];

const normalizeLegalExtractedData = (data) =>
  Object.fromEntries(
    Object.keys(emptyLegalExtractedData).map((sectionKey) => [
      sectionKey,
      Array.isArray(data?.[sectionKey])
        ? data[sectionKey].map((row) => normalizeRowMetadata(row, "OCR"))
        : []
    ])
  );

const LegalReviewWorkspaceSection = ({ config, rows, onAdd, onRemove, onChange }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-slate-950">{config.title}</h3>
          <Badge>{rows.length} rows</Badge>
        </div>
        <p className="text-sm text-slate-500">{config.description}</p>
      </div>
      <button
        type="button"
        onClick={() => onAdd(config.key, config.emptyRow)}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <Plus size={16} />
        Add row
      </button>
    </div>

    {rows.length === 0 ? (
      <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
        No OCR data found for this section.
      </div>
    ) : (
    <div className="overflow-x-auto border-t border-slate-200">
      <table className="min-w-full divide-y divide-slate-200">
        <thead className="bg-slate-50">
          <tr>
            {config.fields.map((field) => (
              <th key={field.name} className="min-w-44 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                {field.label}
              </th>
            ))}
            <th className="min-w-36 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Source</th>
            <th className="min-w-40 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Document / Page</th>
            <th className="min-w-32 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Confidence</th>
            <th className="w-16 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, rowIndex) => (
              <tr key={row.id || rowIndex}>
                {config.fields.map((field) => (
                  <td key={field.name} className="px-4 py-3">
                    {field.type === "select" ? (
                      <select
                        value={row[field.name] ?? ""}
                        onChange={(event) => onChange(config.key, rowIndex, field.name, event.target.value)}
                        className="h-10 w-full min-w-36 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                      >
                        {field.options.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type || "text"}
                        value={row[field.name] ?? ""}
                        onChange={(event) => onChange(config.key, rowIndex, field.name, event.target.value)}
                        className="h-10 w-full min-w-36 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                      />
                  )}
                </td>
              ))}
                <td className="px-4 py-3">
                  <Badge>{sourceLabel(row)}</Badge>
                </td>
                <td className="px-4 py-3 text-sm text-slate-600">
                  <p>{row.sourceDocumentId || "No document"}</p>
                  <p className="text-xs text-slate-500">Page {row.sourcePage || "Not available"}</p>
                </td>
                <td className="px-4 py-3 text-sm font-semibold text-slate-700">{confidenceText(row.confidence)}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => onRemove(config.key, rowIndex)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                    aria-label={`Remove ${config.title} row ${rowIndex + 1}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
    )}
  </section>
);

const ExtractedDataPreviewSection = ({ config, rows }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-950">{config.title}</h3>
        <Badge>{rows.length} rows</Badge>
      </div>
      <p className="text-sm text-slate-500">{config.description}</p>
    </div>
    <div className="overflow-x-auto border-t border-slate-200">
      <table className="min-w-full divide-y divide-slate-200">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Source</th>
            {config.fields.slice(0, 4).map((field) => (
              <th key={field.name} className="min-w-40 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                {field.label}
              </th>
            ))}
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Document / Page</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Confidence</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={config.fields.slice(0, 4).length + 3} className="px-5 py-8 text-center text-sm text-slate-500">
                No extracted or manual rows available for this section.
              </td>
            </tr>
          ) : (
            rows.map((row, rowIndex) => (
              <tr key={row.id || rowIndex}>
                <td className="px-4 py-3">
                  <Badge>{sourceLabel(row)}</Badge>
                </td>
                {config.fields.slice(0, 4).map((field) => (
                  <td key={field.name} className="px-4 py-3 text-sm text-slate-700">
                    {row[field.name] || "Not available"}
                  </td>
                ))}
                <td className="px-4 py-3 text-sm text-slate-600">
                  <p>{row.sourceDocumentId || "No document"}</p>
                  <p className="text-xs text-slate-500">Page {row.sourcePage || "Not available"}</p>
                </td>
                <td className="px-4 py-3 text-sm font-semibold text-slate-700">{confidenceText(row.confidence)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </section>
);

const TabButton = ({ active, children, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-10 rounded-md px-3 text-sm font-semibold ${
      active ? "bg-brand-700 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
    }`}
  >
    {children}
  </button>
);

const ReportSection = ({ title, helper, children }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="border-b border-slate-200 px-5 py-4">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      {helper ? <p className="text-sm text-slate-500">{helper}</p> : null}
    </div>
    {children}
  </section>
);

const getDocumentName = (documentsById, id) => documentsById.get(String(id || ""))?.fileName || id || "Not available";

const firstValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "") || "";

const buildLegalExtractedRows = (extractedData, documentsById) => {
  const contracts = extractedData.contractDetails || [];
  const clauses = extractedData.clauseReview || [];
  const licenses = extractedData.licenseDetails || [];

  const contractRows = contracts.map((contract, index) => {
    const clause = clauses[index] || {};
    return {
      id: `contract-${index}`,
      contractNumber: firstValue(contract.contractNumber, contract.agreementNumber, `Contract row ${index + 1}`),
      partyName: firstValue(contract.partyNames, contract.partyName),
      effectiveDate: firstValue(contract.effectiveDate, contract.contractDate),
      expiryDate: contract.expiryDate,
      renewalDate: contract.renewalDate,
      signaturePresent: isYes(contract.signatureFound) ? "Yes" : "No",
      stampPresent: isYes(contract.stampFound) ? "Yes" : "No",
      clauses: [
        isYes(clause.penaltyClausePresent) ? "Penalty found" : "Penalty missing",
        isYes(clause.terminationClausePresent) ? "Termination found" : "Termination missing",
        isYes(clause.dataPrivacyClausePresent) ? "DPDP/privacy found" : "DPDP/privacy missing"
      ].join(", "),
      source: `${sourceLabel(contract)}${contract.sourceDocumentId ? ` - ${getDocumentName(documentsById, contract.sourceDocumentId)}` : ""}`,
      confidence: confidenceText(contract.confidence)
    };
  });

  const licenseRows = licenses.map((license, index) => ({
    id: `license-${index}`,
    contractNumber: license.licenseNumber || `License row ${index + 1}`,
    partyName: license.issuingAuthority || "License authority",
    effectiveDate: license.issueDate,
    expiryDate: license.expiryDate,
    renewalDate: license.renewalDate || (isYes(license.renewalRequired) ? "Required" : ""),
    signaturePresent: "Not applicable",
    stampPresent: "Not applicable",
    clauses: "License validity reviewed",
    source: `${sourceLabel(license)}${license.sourceDocumentId ? ` - ${getDocumentName(documentsById, license.sourceDocumentId)}` : ""}`,
    confidence: confidenceText(license.confidence)
  }));

  return [...contractRows, ...licenseRows];
};

const ruleAliases = {
  "Contract expired": ["contract expired", "contract expiry"],
  "License expired": ["license expired", "license expiry"],
  "Missing signature": ["missing signature", "signature mandatory"],
  "Missing stamp": ["missing stamp", "stamp mandatory"],
  "Mandatory clause missing": ["mandatory clause missing", "clause mandatory", "penalty clause", "termination clause"],
  "Compliance due date missed": ["compliance due date missed", "compliance due date"],
  "DPDP/privacy clause missing": ["dpdp", "privacy clause", "data privacy clause"]
};

const findRuleFinding = (findings, ruleName) => {
  const aliases = ruleAliases[ruleName] || [ruleName.toLowerCase()];
  return findings.find((finding) => {
    const text = `${finding.issueType || ""} ${finding.policyName || ""} ${finding.ruleCode || ""} ${finding.reason || ""}`.toLowerCase();
    return aliases.some((alias) => text.includes(alias));
  });
};

const buildRuleRows = (findings) =>
  Object.keys(ruleAliases).map((ruleName) => {
    const finding = findRuleFinding(findings, ruleName);
    return {
      ruleName,
      expected: finding?.expectedValue || finding?.policySnapshot?.conditions?.requiredValue || "Compliant record",
      actual: finding?.extractedValue || finding?.reason || "No issue found",
      outcome: finding ? "Fail" : "Pass",
      severity: finding?.severity || finding?.riskLevel || "Low",
      finding
    };
  });

const buildRecommendationItems = (findings, missingClauses, expiringLicenses) => {
  const items = new Set();

  if (expiringLicenses.length) items.add("Renew license and retain renewal evidence.");
  if (findings.some((finding) => /signature/i.test(`${finding.issueType} ${finding.reason}`))) items.add("Get signature on the latest executable document.");
  if (findings.some((finding) => /stamp/i.test(`${finding.issueType} ${finding.reason}`))) items.add("Get stamp where execution or statutory stamping is required.");
  if (missingClauses.length || findings.some((finding) => /clause|dpdp|privacy/i.test(`${finding.issueType} ${finding.reason}`))) {
    items.add("Add missing clause and re-review the contract language.");
  }
  if (findings.some((finding) => /notice|hearing/i.test(`${finding.issueType} ${finding.reason}`))) items.add("Review legal notice and update hearing or current status.");
  if (findings.some((finding) => /compliance/i.test(`${finding.issueType} ${finding.reason}`))) items.add("Update compliance document and attach remediation proof.");

  if (!items.size) items.add("No legal issue is currently generated; retain reviewed documents with the report.");
  return [...items];
};

export const LegalAuditDetailsPage = () => {
  const { auditId } = useParams();
  const [payload, setPayload] = useState({ audit: null, documents: [], findings: [] });
  const [extractedData, setExtractedData] = useState(emptyLegalExtractedData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [rulesRunning, setRulesRunning] = useState(false);
  const [ruleSummary, setRuleSummary] = useState(null);
  const [downloading, setDownloading] = useState("");
  const [ocrPreviewId, setOcrPreviewId] = useState("");
  const [reviewDirty, setReviewDirty] = useState(false);
  const [activeTab, setActiveTab] = useState("Final Report");

  useEffect(() => {
    const loadAudit = async () => {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get(`/legal-audits/${auditId}`);
        setPayload({
          audit: data.audit,
          documents: data.documents || [],
          findings: data.findings || []
        });
        setExtractedData(normalizeLegalExtractedData(data.audit?.extractedData));
        setReviewDirty(false);
      } catch (apiError) {
        setError(apiError.response?.data?.message || "Unable to load legal audit");
      } finally {
        setLoading(false);
      }
    };

    loadAudit();
  }, [auditId]);

  const { audit, documents, findings } = payload;

  const addManualRow = (sectionKey, emptyRow) => {
    setReviewMessage("");
    setReviewDirty(true);
    setExtractedData((current) => ({
      ...current,
      [sectionKey]: [
        ...(current[sectionKey] || []),
        normalizeRowMetadata({ ...emptyRow, sourceType: "Manual" }, "Manual")
      ]
    }));
  };

  const removeManualRow = (sectionKey, rowIndex) => {
    setReviewMessage("");
    setReviewDirty(true);
    setExtractedData((current) => ({
      ...current,
      [sectionKey]: (current[sectionKey] || []).filter((_, index) => index !== rowIndex)
    }));
  };

  const updateManualCell = (sectionKey, rowIndex, fieldName, value) => {
    setReviewMessage("");
    setReviewDirty(true);
    setExtractedData((current) => ({
      ...current,
      [sectionKey]: (current[sectionKey] || []).map((row, index) =>
        index === rowIndex
          ? {
              ...row,
              [fieldName]: value,
              sourceType: row.sourceType === "Manual" ? "Manual" : "Corrected"
            }
          : row
      )
    }));
  };

  const saveManualExtractedData = async () => {
    setReviewSaving(true);
    setReviewMessage("");
    setError("");

    try {
      const { data } = await api.put(`/legal-audits/${auditId}`, {
        extractedData: normalizeLegalExtractedData(extractedData),
        status: "Review Completed",
        reviewCompleted: true
      });

      setPayload((current) => ({
        ...current,
        audit: data.audit
      }));
      setExtractedData(normalizeLegalExtractedData(data.audit.extractedData));
      setReviewDirty(false);
      setReviewMessage("Review workspace saved and marked complete.");
      setActiveTab("Rule Comparison");
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to save legal extracted data");
    } finally {
      setReviewSaving(false);
    }
  };

  const runLegalCheck = async () => {
    if (!canRunLegalCheck) return;
    setRulesRunning(true);
    setReviewMessage("");
    setError("");

    try {
      const { data } = await api.post(`/legal-audits/${auditId}/run-rules`);
      setPayload((current) => ({
        ...current,
        audit: data.audit,
        findings: data.findings || []
      }));
      setRuleSummary(data.summary || null);
      setReviewMessage("Legal audit checks completed successfully.");
      setActiveTab("Rule Comparison");
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to run legal audit checks");
    } finally {
      setRulesRunning(false);
    }
  };

  const exportReport = async (format) => {
    setDownloading(format);
    setError("");

    try {
      await downloadFile(
        `/legal-audits/${auditId}/report/${format}`,
        `${auditId}-legal-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`);
    } finally {
      setDownloading("");
    }
  };

  const extractedSummary = legalSectionConfig.map((section) => ({
    title: section.title,
    count: audit?.extractedData?.[section.key]?.length || 0
  }));

  const reviewCompleted = Boolean(audit?.reviewCompleted) || isReviewCompleteStatus(audit?.status);
  const canRunLegalCheck = Boolean(audit) && reviewCompleted && !reviewDirty;

  const missingClauses = (audit?.extractedData?.clauseReview || []).flatMap((row, index) => {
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

  const expiringLicenses = (audit?.extractedData?.licenseDetails || [])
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

  const expiredContracts = (audit?.extractedData?.contractDetails || [])
    .map((contract, index) => ({
      label: contract.partyNames || `Contract row ${index + 1}`,
      remainingDays: daysUntil(contract.expiryDate)
    }))
    .filter((contract) => contract.remainingDays !== null && contract.remainingDays < 0);

  const missedComplianceItems = (audit?.extractedData?.complianceDetails || []).filter((item) => {
    const dueDate = toDate(item.dueDate);
    const completionDate = toDate(item.completionDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return (dueDate && completionDate && completionDate > dueDate) || (dueDate && !completionDate && dueDate < today);
  });

  const highRiskIssues = findings.filter((finding) => ["High", "Critical"].includes(finding.riskLevel)).length;
  const openIssues = findings.filter((finding) => finding.status !== "Closed").length;
  const penaltyExposure = findings.reduce((total, finding) => total + Number(finding.recoverySuggested || 0), 0);
  const documentsById = new Map(documents.map((document) => [String(document._id), document]));
  const legalExtractedRows = buildLegalExtractedRows(extractedData, documentsById);
  const legalRuleRows = buildRuleRows(findings);
  const recommendationItems = buildRecommendationItems(findings, missingClauses, expiringLicenses);

  const recommendation = !audit
    ? ""
    : findings.length === 0
      ? "No legal objections are recorded. Run legal checks after data entry to finalize the recommendation."
      : audit.finalStatus === "Insufficient Documents"
        ? "Collect missing legal documents and execution evidence before relying on this audit outcome."
        : audit.finalStatus === "High Risk"
          ? "Escalate to legal leadership and resolve high-risk obligations before relying on the report."
          : "Resolve listed legal objections, update compliance trackers, and retain remediation evidence with the report.";

  return (
    <>
      <PageHeader
        title={audit?.auditId || "Legal Audit Details"}
        eyebrow="Legal audit"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={runLegalCheck}
              disabled={rulesRunning || !canRunLegalCheck}
              title={!canRunLegalCheck ? "Save the review workspace before running legal checks" : "Run legal checks"}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {rulesRunning ? <Loader2 className="animate-spin" size={18} /> : <PlayCircle size={18} />}
              {rulesRunning ? "Running..." : "Run Legal Check"}
            </button>
            <button
              type="button"
              onClick={() => exportReport("pdf")}
              disabled={!audit || Boolean(downloading)}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <FileText size={18} />
              {downloading === "pdf" ? "Preparing..." : "Download PDF"}
            </button>
            <button
              type="button"
              onClick={() => exportReport("excel")}
              disabled={!audit || Boolean(downloading)}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <FileSpreadsheet size={18} />
              {downloading === "excel" ? "Preparing..." : "Export Excel"}
            </button>
            <Link
              to="/legal/reports"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={18} />
              Back to reports
            </Link>
          </div>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading legal audit...
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        {audit ? (
          <>
            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                    <Building2 size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Header</h2>
                    <p className="text-sm text-slate-500">Legal audit report identity and export actions.</p>
                  </div>
                </div>
              </div>
              <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-4">
                <SummaryItem label="Audit ID" value={audit.auditId} />
                <SummaryItem label="Legal Audit Type" value={audit.legalAuditType} />
                <SummaryItem label="Date" value={formatDateTime(audit.updatedAt || audit.createdAt)} />
                <SummaryItem label="Company / Branch" value={`${audit.companyName || "Not available"} / ${audit.branch || "Not available"}`} />
                <SummaryItem label="Responsible Person / Party" value={audit.responsiblePerson} />
                <SummaryItem label="Department" value={audit.department} />
                <SummaryItem label="Status" value={audit.finalStatus || audit.status} badge />
                <div className="rounded-md bg-slate-50 px-3 py-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Exports</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => exportReport("pdf")}
                      disabled={!audit || Boolean(downloading)}
                      title="Download PDF"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <FileText size={17} />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportReport("excel")}
                      disabled={!audit || Boolean(downloading)}
                      title="Export Excel"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <FileSpreadsheet size={17} />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
              <KpiCard label="Documents Reviewed" value={documents.length} helper="Uploaded legal evidence" icon={FileText} />
              <KpiCard label="Open Issues" value={openIssues} helper="Generated issues not closed" icon={FileSearch} />
              <KpiCard label="High Risk Issues" value={highRiskIssues} helper="High or Critical severity" icon={Gavel} />
              <KpiCard label="Expired Items" value={expiredContracts.length + expiringLicenses.filter((license) => license.status === "Expired").length} helper="Expired contracts or licenses" icon={RefreshCcw} />
              <KpiCard label="Missing Clauses" value={missingClauses.length} helper="Mandatory clause gaps" icon={ClipboardList} />
              <KpiCard label="Penalty Exposure" value={penaltyExposure ? `INR ${penaltyExposure.toLocaleString("en-IN")}` : "Not available"} helper="If available in findings" icon={Gavel} />
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap gap-2">
                {auditTabs.map((tab) => (
                  <TabButton key={tab} active={activeTab === tab} onClick={() => setActiveTab(tab)}>
                    {tab}
                  </TabButton>
                ))}
              </div>
            </section>

            {activeTab === "Final Report" ? (
            <>
              <ReportSection title="Documents" helper="Contracts, licenses, agreements, notices, and supporting legal records reviewed.">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {["Contract / License / Agreement / Notice", "OCR status", "Confidence", "View / Download"].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {documents.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="px-5 py-8 text-center text-sm text-slate-500">
                            No legal documents uploaded.
                          </td>
                        </tr>
                      ) : (
                        documents.map((document) => {
                          return (
                            <tr key={document._id}>
                              <td className="px-5 py-4">
                                <p className="font-semibold text-slate-950">{document.fileName}</p>
                                <p className="text-sm text-slate-500">{document.documentType}</p>
                              </td>
                              <td className="px-5 py-4">
                                <Badge>{document.ocrStatus || document.status || "Pending"}</Badge>
                              </td>
                              <td className="px-5 py-4 text-sm font-semibold text-slate-700">{confidenceText(document.ocrConfidence)}</td>
                              <td className="px-5 py-4">
                                <div className="flex gap-2">
                                  {document.accessId ? (
                                    <>
                                      <DocumentPreview document={document} />
                                      <DocumentDownloadButton document={document} />
                                    </>
                                  ) : (
                                    <span className="text-sm text-slate-400">Not available</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </ReportSection>

              <ReportSection title="Extracted vs Corrected Data" helper="Legal OCR or AI data with reviewer corrections.">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {[
                          "Contract number",
                          "Party name",
                          "Effective date",
                          "Expiry date",
                          "Renewal date",
                          "Signature present",
                          "Stamp present",
                          "Clauses found / missing",
                          "Source",
                          "Confidence"
                        ].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {legalExtractedRows.length === 0 ? (
                        <tr>
                          <td colSpan="10" className="px-5 py-8 text-center text-sm text-slate-500">
                            No extracted or corrected legal data found.
                          </td>
                        </tr>
                      ) : (
                        legalExtractedRows.map((row) => (
                          <tr key={row.id}>
                            <td className="px-5 py-4 text-sm font-semibold text-slate-950">{valueText(row.contractNumber)}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{valueText(row.partyName)}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{valueText(row.effectiveDate)}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{valueText(row.expiryDate)}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{valueText(row.renewalDate)}</td>
                            <td className="px-5 py-4">
                              <Badge>{row.signaturePresent}</Badge>
                            </td>
                            <td className="px-5 py-4">
                              <Badge>{row.stampPresent}</Badge>
                            </td>
                            <td className="max-w-sm px-5 py-4 text-sm leading-6 text-slate-700">{row.clauses}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{row.source || "Not available"}</td>
                            <td className="px-5 py-4 text-sm font-semibold text-slate-700">{row.confidence}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </ReportSection>

              <ReportSection title="Rule Comparison" helper="Required legal rules compared against extracted and corrected data.">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {["Rule", "Expected", "Actual", "Pass / Fail", "Severity"].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {legalRuleRows.map((row) => (
                        <tr key={row.ruleName}>
                          <td className="px-5 py-4 font-semibold text-slate-950">{row.ruleName}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{row.expected}</td>
                          <td className="max-w-lg px-5 py-4 text-sm leading-6 text-slate-700">{row.actual}</td>
                          <td className="px-5 py-4">
                            <Badge>{row.outcome}</Badge>
                          </td>
                          <td className="px-5 py-4">
                            <Badge>{row.severity}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ReportSection>

              {findings.length > 0 ? (
                <ReportSection title="Legal Objection / Issue Section" helper="Generated legal issues requiring remediation.">
                  <div className="divide-y divide-slate-100">
                    {findings.map((finding) => (
                      <article key={finding._id} className="px-5 py-4">
                        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                          <div>
                            <h3 className="text-base font-semibold text-slate-950">{finding.issueType}</h3>
                            <p className="mt-1 text-sm leading-6 text-slate-600">{finding.reason || finding.aiExplanation || "Reason not available"}</p>
                          </div>
                          <Badge>{finding.riskLevel}</Badge>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                          <SummaryItem label="Document / Party" value={finding.documentName} />
                          <SummaryItem label="Expected" value={finding.expectedValue} />
                          <SummaryItem label="Actual" value={finding.extractedValue} />
                        </div>
                      </article>
                    ))}
                  </div>
                </ReportSection>
              ) : null}

              <ReportSection title="Recommendation" helper="Legal remediation actions based on extracted data and rule issues.">
                <div className="space-y-3 p-5">
                  <div className="rounded-md bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                    {recommendation}
                  </div>
                  {recommendationItems.map((item) => (
                    <div key={item} className="rounded-md border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-700">
                      {item}
                    </div>
                  ))}
                  <div className="rounded-md bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
                    <span className="font-semibold">Auditor remarks: </span>
                    {audit.remarks || "No auditor remarks recorded."}
                  </div>
                </div>
              </ReportSection>
            </>
            ) : null}

            {activeTab === "Documents" ? (
            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                    <FileText size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Uploaded Legal Documents</h2>
                    <p className="text-sm text-slate-500">Run OCR to auto-fill structured review rows</p>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["File", "Document Type", "Size", "OCR Status", "Confidence", "Pages", "OCR Details", "Processing"].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.length === 0 ? (
                      <tr>
                        <td colSpan="8" className="px-5 py-10 text-center text-sm text-slate-500">
                          No legal documents uploaded for this audit.
                        </td>
                      </tr>
                    ) : (
                      documents.map((document) => (
                        <tr key={document._id}>
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-950">{document.fileName}</p>
                            <p className="text-sm text-slate-500">{document.mimeType}</p>
                            {document.ocrText ? (
                              <div className="mt-3">
                                <button
                                  type="button"
                                  onClick={() => setOcrPreviewId((current) => (current === document._id ? "" : document._id))}
                                  className="text-sm font-semibold text-brand-700 hover:text-brand-900"
                                >
                                  {ocrPreviewId === document._id ? "Hide OCR preview" : "Show OCR preview"}
                                </button>
                                {ocrPreviewId === document._id ? (
                                  <pre className="mt-2 max-h-40 max-w-xl overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs leading-5 text-slate-700">
                                    {document.ocrText.slice(0, 1600)}
                                  </pre>
                                ) : null}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-700">{document.documentType}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{formatBytes(document.size)}</td>
                          <td className="px-5 py-4">
                            <Badge>{document.ocrStatus || document.status || "Pending"}</Badge>
                            <p className="mt-1 text-xs text-slate-500">{document.status}</p>
                          </td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-700">{confidenceText(document.ocrConfidence)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{document.pageCount || 0}</td>
                          <td className="max-w-sm px-5 py-4 text-sm text-slate-700">
                            <p className="font-semibold text-slate-900">{document.ocrProvider || "Not configured"}</p>
                            <p className="mt-1 text-slate-500">{document.detectedDocumentType || document.documentType}</p>
                            {document.processedAt ? <p className="mt-1 text-xs text-slate-500">{formatDateTime(document.processedAt)}</p> : null}
                            {document.extractionSource && document.extractionSource !== "None" ? (
                              <div className="mt-2 rounded-md bg-slate-50 px-2 py-2">
                                <p className="text-xs font-semibold uppercase text-slate-500">Extraction</p>
                                <p className="mt-1 text-sm font-semibold text-slate-800">{sourceLabels[document.extractionSource] || document.extractionSource}</p>
                                {document.modelName ? <p className="text-xs text-slate-500">Model: {document.modelName}</p> : null}
                                {document.extractionConfidence ? <p className="text-xs text-slate-500">Confidence: {confidenceText(document.extractionConfidence)}</p> : null}
                                {document.fallbackReason ? <p className="mt-1 text-xs text-amber-800">{document.fallbackReason}</p> : null}
                              </div>
                            ) : null}
                            {documentWarnings(document).length ? (
                              <div className="mt-2 space-y-1">
                                {documentWarnings(document).slice(0, 3).map((warning) => (
                                  <p key={warning} className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
                                    {warning}
                                  </p>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex flex-wrap gap-2">
                              <DocumentProcessingActions
                                document={document}
                                onDocumentChange={(updated) => setPayload((current) => ({
                                  ...current,
                                  documents: current.documents.map((item) => item._id === document._id ? updated : item)
                                }))}
                              />
                              <DocumentExtractionActions document={document} />
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
            ) : null}

            {activeTab === "OCR Extracted Data" ? (
            <>
            <section className="grid gap-4 xl:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Uploaded Documents</h2>
                <p className="mt-2 text-sm text-slate-500">{documents.length} document records attached to this legal audit.</p>
                <div className="mt-4 space-y-2">
                  {documents.length === 0 ? (
                    <p className="text-sm text-slate-500">No uploaded legal documents.</p>
                  ) : (
                    documents.slice(0, 5).map((document) => (
                      <div key={document._id} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2">
                        <span className="text-sm font-semibold text-slate-700">{document.documentType}</span>
                        <span className="text-xs text-slate-500">{document.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Extracted Legal Data</h2>
                <p className="mt-2 text-sm text-slate-500">Editable OCR output captured across legal review sections.</p>
                <div className="mt-4 space-y-2">
                  {extractedSummary.map((item) => (
                    <div key={item.title} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2">
                      <span className="text-sm font-semibold text-slate-700">{item.title}</span>
                      <span className="text-sm text-slate-500">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Compliance Check Summary</h2>
                <p className="mt-2 text-sm text-slate-500">
                  {findings.length} legal objection records generated from active legal rules.
                </p>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <span className="text-sm font-semibold text-slate-700">High Risk</span>
                    <span className="text-sm text-slate-500">{findings.filter((finding) => finding.riskLevel === "High").length}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <span className="text-sm font-semibold text-slate-700">Missing Clauses</span>
                    <span className="text-sm text-slate-500">{missingClauses.length}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <span className="text-sm font-semibold text-slate-700">Expired / Expiring Licenses</span>
                    <span className="text-sm text-slate-500">{expiringLicenses.length}</span>
                  </div>
                  <div className="rounded-md bg-amber-50 px-3 py-3 text-sm leading-6 text-amber-900">{recommendation}</div>
                </div>
              </div>
            </section>
            <section className="space-y-4">
              {legalSectionConfig.map((config) => (
                <ExtractedDataPreviewSection key={config.key} config={config} rows={extractedData[config.key] || []} />
              ))}
            </section>
            </>
            ) : null}

            {activeTab === "Rule Comparison" ? (
            <section className="grid gap-4 xl:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-lg font-semibold text-slate-950">Missing Clauses</h2>
                  <p className="text-sm text-slate-500">Mandatory legal clause gaps from reviewed clause data.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {["Source", "Clause", "Extracted", "Expected"].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {missingClauses.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="px-5 py-8 text-center text-sm text-slate-500">
                            No missing mandatory clauses identified.
                          </td>
                        </tr>
                      ) : (
                        missingClauses.map((item) => (
                          <tr key={`${item.source}-${item.clause}`}>
                            <td className="px-5 py-4 text-sm text-slate-700">{item.source}</td>
                            <td className="px-5 py-4 font-semibold text-slate-950">{item.clause}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{item.extractedValue}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{item.expectedValue}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-lg font-semibold text-slate-950">Expired / Expiring Licenses</h2>
                  <p className="text-sm text-slate-500">Licenses expiring within 30 days or already expired.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {["License", "Authority", "Expiry", "Days", "Status"].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {expiringLicenses.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="px-5 py-8 text-center text-sm text-slate-500">
                            No expired or expiring licenses identified.
                          </td>
                        </tr>
                      ) : (
                        expiringLicenses.map((license) => (
                          <tr key={`${license.licenseNumber}-${license.expiryDate}`}>
                            <td className="px-5 py-4 font-semibold text-slate-950">{license.licenseNumber}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{license.issuingAuthority || "Not available"}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{license.expiryDate || "Not available"}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{license.remainingDays}</td>
                            <td className="px-5 py-4">
                              <Badge>{license.status}</Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
            ) : null}

            {activeTab === "Manual Correction" ? (
            <section className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                      <ClipboardList size={20} />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-slate-950">Review Workspace</h2>
                      <p className="text-sm text-slate-500">
                        Confirm or correct auto-filled OCR data before running legal checks.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={saveManualExtractedData}
                    disabled={reviewSaving}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    {reviewSaving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                    {reviewSaving ? "Saving..." : "Complete review"}
                  </button>
                </div>
                {reviewMessage ? (
                  <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    {reviewMessage}
                  </div>
                ) : null}
              </div>

              {legalSectionConfig.map((config) => (
                <LegalReviewWorkspaceSection
                  key={config.key}
                  config={config}
                  rows={extractedData[config.key] || []}
                  onAdd={addManualRow}
                  onRemove={removeManualRow}
                  onChange={updateManualCell}
                />
              ))}
            </section>
            ) : null}

            {activeTab === "Rule Comparison" ? (
            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                    <FileSearch size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Legal Objectionable Data</h2>
                    <p className="text-sm text-slate-500">
                      {findings.length ? `${findings.length} auto-generated finding records available` : "No legal findings generated yet"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={runLegalCheck}
                  disabled={rulesRunning || !canRunLegalCheck}
                  title={!canRunLegalCheck ? "Save the review workspace before running legal checks" : "Run legal checks"}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  {rulesRunning ? <Loader2 className="animate-spin" size={18} /> : <PlayCircle size={18} />}
                  {rulesRunning ? "Running checks..." : "Run Legal Check"}
                </button>
              </div>

              {ruleSummary ? (
                <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 md:grid-cols-4">
                  <DetailItem label="Generated Findings" value={ruleSummary.totalFindings} />
                  <DetailItem label="High Risk" value={ruleSummary.highRiskFindings} />
                  <DetailItem label="Risk Band" value={ruleSummary.riskBand} />
                  <DetailItem label="Final Status" value={ruleSummary.finalStatus} />
                </div>
              ) : null}

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Issue", "Document", "Extracted", "Expected", "Risk", "Status"].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {findings.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="px-5 py-10 text-center text-sm text-slate-500">
                          No objectionable legal findings generated yet.
                        </td>
                      </tr>
                    ) : (
                      findings.map((finding) => (
                        <tr key={finding._id}>
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-950">{finding.issueType}</p>
                            <p className="mt-1 max-w-xl text-sm text-slate-500">{finding.reason}</p>
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.documentName || "Not available"}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.extractedValue || "Not available"}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.expectedValue || "Not available"}</td>
                          <td className="px-5 py-4">
                            <Badge>{finding.riskLevel}</Badge>
                          </td>
                          <td className="px-5 py-4">
                            <Badge>{finding.status}</Badge>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
};
