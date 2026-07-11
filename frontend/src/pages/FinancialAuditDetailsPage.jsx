import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileSearch,
  FileText,
  Loader2,
  PlayCircle,
  Plus,
  RefreshCcw,
  ReceiptText,
  Save,
  TrendingUp,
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

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const valueText = (value) => {
  if (value === null || value === undefined || value === "") return "Not available";
  return String(value);
};

const DetailItem = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <p className="mt-1 text-sm font-semibold text-slate-900">{value || "Not available"}</p>
  </div>
);

const SummaryItem = ({ label, value, badge = false }) => (
  <div className="rounded-md bg-slate-50 px-3 py-3">
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <div className="mt-1">
      {badge ? <Badge>{value || "Not available"}</Badge> : <p className="text-sm font-semibold text-slate-950">{value || "Not available"}</p>}
    </div>
  </div>
);

const KpiCard = ({ label, value, helper, icon: Icon }) => (
  <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
        <Icon size={19} />
      </div>
    </div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    <p className="mt-1 min-h-5 text-sm text-slate-500">{helper}</p>
  </article>
);

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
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

const modeOptions = ["DA", "FA", "Fuel", "Toll", "Hotel", "Invoice", "Other"];

const emptyExtractedData = {
  expenseStatementEntries: [],
  hotelDetails: [],
  fuelDetails: [],
  tollDetails: [],
  invoiceDetails: []
};

const dateFieldNames = new Set(["date", "checkInDate", "checkOutDate", "billDate", "tollDate", "invoiceDate"]);

const monthLookup = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12"
};

const padDatePart = (value) => String(value || "").padStart(2, "0");

const normalizeDateInputValue = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const namedMonth = raw.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s,/-]+(\d{4})$/);
  if (namedMonth) {
    const month = monthLookup[namedMonth[2].toLowerCase()];
    return month ? `${namedMonth[3]}-${month}-${padDatePart(namedMonth[1])}` : raw;
  }

  const numericDate = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (numericDate) {
    return `${numericDate[3]}-${padDatePart(numericDate[2])}-${padDatePart(numericDate[1])}`;
  }

  return raw;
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
  ...Object.fromEntries(
    Object.entries(row || {}).map(([key, value]) => [
      key,
      dateFieldNames.has(key) ? normalizeDateInputValue(value) : value
    ])
  )
});

const sourceLabel = (row) => sourceLabels[row?.sourceType] || sourceLabels.OCR;

const confidenceText = (value) => {
  if (value === "" || value === undefined || value === null) return "Not available";
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number <= 1 ? `${Math.round(number * 100)}%` : `${Math.round(number)}%`;
};

const confidenceNumber = (value) => {
  if (value === "" || value === undefined || value === null) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return number > 1 ? number / 100 : number;
};

const isMissingValue = (value) => value === "" || value === undefined || value === null;

const documentWarnings = (document) => [
  ...(Array.isArray(document?.ocrWarnings) ? document.ocrWarnings : []),
  ...(document?.processingError ? [document.processingError] : []),
  ...(Array.isArray(document?.pages) ? document.pages.map((page) => page.error).filter(Boolean) : [])
];

const sectionConfig = [
  {
    key: "expenseStatementEntries",
    title: "Expense Statement Entries",
    description: "Review OCR-filled travel and allowance rows.",
    emptyRow: {
      date: "",
      day: "",
      station: "",
      description: "",
      mode: "DA",
      claimedAmount: "",
      remarks: ""
    },
    fields: [
      { name: "date", label: "Date", type: "date" },
      { name: "day", label: "Day" },
      { name: "station", label: "Station" },
      { name: "description", label: "Description" },
      { name: "mode", label: "Mode", type: "select", options: modeOptions },
      { name: "claimedAmount", label: "Claimed Amount", type: "number" },
      { name: "remarks", label: "Remarks" }
    ]
  },
  {
    key: "hotelDetails",
    title: "Hotel Details",
    description: "Hotel invoices, stay period, GST and verified amount details.",
    emptyRow: {
      hotelName: "",
      invoiceNumber: "",
      checkInDate: "",
      checkOutDate: "",
      numberOfNights: "",
      claimedAmount: "",
      verifiedAmount: "",
      gstNumber: ""
    },
    fields: [
      { name: "hotelName", label: "Hotel Name" },
      { name: "invoiceNumber", label: "Invoice Number" },
      { name: "checkInDate", label: "Check-In Date", type: "date" },
      { name: "checkOutDate", label: "Check-Out Date", type: "date" },
      { name: "numberOfNights", label: "Nights", type: "number" },
      { name: "claimedAmount", label: "Claimed Amount", type: "number" },
      { name: "verifiedAmount", label: "Verified Amount", type: "number" },
      { name: "gstNumber", label: "GST Number" }
    ]
  },
  {
    key: "fuelDetails",
    title: "Fuel Details",
    description: "Fuel bill values, quantity, distance and mileage details.",
    emptyRow: {
      billDate: "",
      fuelQuantity: "",
      fuelRate: "",
      claimedAmount: "",
      distanceKm: "",
      mileage: ""
    },
    fields: [
      { name: "billDate", label: "Bill Date", type: "date" },
      { name: "fuelQuantity", label: "Fuel Quantity", type: "number" },
      { name: "fuelRate", label: "Fuel Rate", type: "number" },
      { name: "claimedAmount", label: "Claimed Amount", type: "number" },
      { name: "distanceKm", label: "Distance KM", type: "number" },
      { name: "mileage", label: "Mileage", type: "number" }
    ]
  },
  {
    key: "tollDetails",
    title: "Toll Details",
    description: "Toll plaza and FASTag verification values.",
    emptyRow: {
      tollDate: "",
      plazaName: "",
      claimedAmount: "",
      verifiedAmount: ""
    },
    fields: [
      { name: "tollDate", label: "Toll Date", type: "date" },
      { name: "plazaName", label: "Plaza Name" },
      { name: "claimedAmount", label: "Claimed Amount", type: "number" },
      { name: "verifiedAmount", label: "Verified Amount", type: "number" }
    ]
  },
  {
    key: "invoiceDetails",
    title: "Invoice Details",
    description: "Vendor invoice and GST verification details.",
    emptyRow: {
      vendorName: "",
      invoiceNumber: "",
      invoiceDate: "",
      gstin: "",
      claimedAmount: "",
      verifiedAmount: ""
    },
    fields: [
      { name: "vendorName", label: "Vendor Name" },
      { name: "invoiceNumber", label: "Invoice Number" },
      { name: "invoiceDate", label: "Invoice Date", type: "date" },
      { name: "gstin", label: "GSTIN" },
      { name: "claimedAmount", label: "Claimed Amount", type: "number" },
      { name: "verifiedAmount", label: "Verified Amount", type: "number" }
    ]
  }
];

const normalizeExtractedData = (data) =>
  Object.fromEntries(
    Object.keys(emptyExtractedData).map((sectionKey) => [
      sectionKey,
      Array.isArray(data?.[sectionKey])
        ? data[sectionKey].map((row) => normalizeRowMetadata(row, "OCR"))
        : []
    ])
  );

const ReviewWorkspaceSection = ({ config, rows, onAdd, onRemove, onChange }) => (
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
        Add fallback row
      </button>
    </div>

    {rows.length === 0 ? (
      <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
        No missing or low-confidence fields found for this section. Add a row only if the document was not parsed.
      </div>
    ) : (
    <div className="overflow-x-auto border-t border-slate-200">
      <table className="min-w-full divide-y divide-slate-200">
        <thead className="bg-slate-50">
          <tr>
            {config.fields.map((field) => (
              <th key={field.name} className="min-w-40 px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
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
                        onChange={(event) => onChange(config.key, row.__rowIndex ?? rowIndex, field.name, event.target.value)}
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
                        onChange={(event) => onChange(config.key, row.__rowIndex ?? rowIndex, field.name, event.target.value)}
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
                    onClick={() => onRemove(config.key, row.__rowIndex ?? rowIndex)}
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

const ReportSection = ({ title, children, helper }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="border-b border-slate-200 px-5 py-4">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      {helper ? <p className="text-sm text-slate-500">{helper}</p> : null}
    </div>
    {children}
  </section>
);

const getDocumentName = (documentsById, id) => documentsById.get(String(id || ""))?.fileName || id || "Not available";

const buildExtractedComparisonRows = (extractedData, documentsById) =>
  sectionConfig.flatMap((section) =>
    (extractedData[section.key] || []).flatMap((row, rowIndex) =>
      section.fields.map((field) => {
        const value = row[field.name];
        const wasCorrected = ["Corrected", "Manual"].includes(row.sourceType);

        return {
          id: `${section.key}-${rowIndex}-${field.name}`,
          fieldCategory: `${section.title} / ${field.label}`,
          originalValue: value === "" || value === undefined || value === null ? "Not available" : String(value),
          correctedValue: wasCorrected ? valueText(value) : "No correction",
          source: `${sourceLabel(row)}${row.sourceDocumentId ? ` - ${getDocumentName(documentsById, row.sourceDocumentId)}` : ""}`,
          confidence: confidenceText(row.confidence),
          status: wasCorrected ? "Corrected" : "Captured"
        };
      })
    )
  );

const getRuleExpected = (finding) => {
  const snapshot = finding.policySnapshot || {};
  const limits = snapshot.limits || {};
  const conditions = snapshot.conditions || {};
  const expected =
    finding.expectedValue ||
    limits.amount ||
    limits.threshold ||
    limits.mileage ||
    limits.days ||
    conditions.requiredValue ||
    conditions.value ||
    conditions.operator ||
    "";

  return expected === "" || expected === undefined || expected === null ? "Configured rule" : String(expected);
};

const getRuleActual = (finding) => {
  const actual = finding.claimedValue ?? finding.extractedValue ?? finding.reason ?? "";
  if (actual === "" || actual === undefined || actual === null) return "Not available";
  return typeof actual === "number" ? currency.format(actual) : String(actual);
};

const getFindingOutcome = (finding) => (toNumber(finding.difference) > 0 || ["High", "Critical"].includes(finding.riskLevel) ? "Fail" : "Pass");

export const FinancialAuditDetailsPage = () => {
  const { auditId } = useParams();
  const [payload, setPayload] = useState({ audit: null, documents: [], findings: [] });
  const [extractedData, setExtractedData] = useState(emptyExtractedData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [rulesRunning, setRulesRunning] = useState(false);
  const [ruleSummary, setRuleSummary] = useState(null);
  const [downloading, setDownloading] = useState("");
  const [ocrPreviewId, setOcrPreviewId] = useState("");
  const [batchRunning, setBatchRunning] = useState("");
  const [reviewDirty, setReviewDirty] = useState(false);
  const [activeTab, setActiveTab] = useState("Final Report");

  useEffect(() => {
    const loadAudit = async () => {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get(`/financial-audits/${auditId}`);
        setPayload({
          audit: data.audit,
          documents: data.documents || [],
          findings: data.findings || []
        });
        setExtractedData(normalizeExtractedData(data.audit?.extractedData));
        setReviewDirty(false);
      } catch (apiError) {
        setError(apiError.response?.data?.message || "Unable to load financial audit");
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
              correctedFields: [...new Set([...(row.correctedFields || []), fieldName])],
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
      const { data } = await api.put(`/financial-audits/${auditId}`, {
        extractedData: normalizeExtractedData(extractedData),
        status: "Review Completed",
        reviewCompleted: true
      });

      setPayload((current) => ({
        ...current,
        audit: data.audit
      }));
      setExtractedData(normalizeExtractedData(data.audit.extractedData));
      setReviewDirty(false);
      setReviewMessage("Review workspace saved and marked complete.");
      setActiveTab("Rule Comparison");
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to save extracted data");
    } finally {
      setReviewSaving(false);
    }
  };

  const runAuditCheck = async () => {
    if (!canRunAudit) return;
    setRulesRunning(true);
    setReviewMessage("");
    setError("");

    try {
      const { data } = await api.post(`/financial-audits/${auditId}/run-rules`);
      setPayload((current) => ({
        ...current,
        audit: data.audit,
        findings: data.findings || []
      }));
      setRuleSummary(data.summary || null);
      setReviewMessage("Audit checks completed and findings were regenerated.");
      setActiveTab("Rule Comparison");
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to run audit checks");
    } finally {
      setRulesRunning(false);
    }
  };

  const exportReport = async (format) => {
    setDownloading(format);
    setError("");

    try {
      await downloadFile(
        `/financial-audits/${auditId}/report/${format}`,
        `${auditId}-financial-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`);
    } finally {
      setDownloading("");
    }
  };

  const runAllOcr = async () => {
    if (!documents.length || batchRunning) return;

    setBatchRunning("ocr");
    setReviewMessage("");
    setError("");
    let queued = 0;
    const failures = [];

    try {
      for (const document of documents) {
        try {
          const { data } = await api.post(`/documents/${encodeURIComponent(document.accessId)}/process`, { force: false, processingVersion: "v2" });
          queued += 1;
          setPayload((current) => ({
            ...current,
            documents: current.documents.map((currentDocument) =>
              currentDocument._id === document._id ? data.document : currentDocument
            )
          }));
        } catch (apiError) {
          const message = apiError.response?.data?.message || "Unable to run OCR for this document";
          failures.push(`${document.fileName}: ${message}`);
        }
      }

      setReviewMessage(
        failures.length
          ? `Processing queued for ${queued} of ${documents.length} document(s). Not queued: ${failures.join(" ")}`
          : `Processing queued for ${queued} document(s). Status will update as the worker processes each job.`
      );
    } finally {
      setBatchRunning("");
    }
  };

  const runAllExtraction = async () => {
    const readyDocuments = documents.filter((document) => ["completed", "needs_review"].includes(document.processingStatus) || String(document.ocrText || "").trim());

    if (!readyDocuments.length || batchRunning) {
      setError("Run OCR successfully on at least one document before AI extraction.");
      return;
    }

    setBatchRunning("extraction");
    setReviewMessage("");
    setError("");
    let queued = 0;
    const failures = [];

    try {
      for (const document of readyDocuments) {
        try {
          await api.post(`/documents/${encodeURIComponent(document.accessId)}/extract`, { allowNeedsReview: false });
          queued += 1;
        } catch (apiError) {
          failures.push(`${document.fileName}: ${apiError.response?.data?.message || "Unable to run AI extraction"}`);
        }
      }

      setReviewMessage(
        failures.length
          ? `AI extraction queued for ${queued} of ${readyDocuments.length} OCR-ready document(s). Not queued: ${failures.join(" ")}`
          : `AI extraction queued for ${queued} document(s). Each document panel shows real worker status.`
      );
    } finally {
      setBatchRunning("");
    }
  };

  const extractedSummary = audit
    ? sectionConfig.map((section) => ({
        title: section.title,
        count: audit.extractedData?.[section.key]?.length || 0
      }))
    : [];

  const reviewCompleted = Boolean(audit?.reviewCompleted) || isReviewCompleteStatus(audit?.status);
  const canRunAudit = Boolean(audit) && reviewCompleted && !reviewDirty;

  const recommendation = !audit
    ? ""
    : findings.length === 0
      ? "No objectionable findings have been generated. Run audit checks after data entry to finalize the recommendation."
      : audit.finalStatus === "Insufficient Documents"
        ? "Obtain missing supporting documents before generating the report."
        : audit.finalStatus === "High Risk"
          ? "Escalate for senior financial review and resolve high-risk findings before relying on the report."
          : "Resolve objectionable findings and reconcile verified amounts with the generated report.";

  const allExtractedRows = sectionConfig.flatMap((section) => extractedData[section.key] || []);
  const fallbackClaimedTotal = allExtractedRows.reduce((total, row) => total + toNumber(row.claimedAmount), 0);
  const fallbackVerifiedTotal = allExtractedRows.reduce((total, row) => total + toNumber(row.verifiedAmount), 0);
  const totalClaimed = toNumber(audit?.totalClaimedAmount) || fallbackClaimedTotal;
  const amountUnderObjection =
    toNumber(audit?.totalObjectionableAmount) ||
    findings.reduce((total, finding) => total + Math.max(toNumber(finding.difference), 0), 0);
  const recoveryAmount = findings.reduce(
    (total, finding) => total + Math.max(toNumber(finding.recoverySuggested ?? finding.difference), 0),
    0
  );
  const totalVerified = toNumber(audit?.totalVerifiedAmount) || Math.max(fallbackVerifiedTotal || totalClaimed - amountUnderObjection, 0);

  const reportRecommendations =
    findings.length === 0
      ? ["No generated findings are present. Mark this audit as clean after final reviewer confirmation."]
      : [
          ...new Set(
            findings.map((finding) => {
              const text = `${finding.findingType || ""} ${finding.category || ""} ${finding.reason || ""}`.toLowerCase();

              if (finding.riskLevel === "High") return "Treat high severity items as urgent recovery or senior review actions.";
              if (text.includes("gst")) return "Request a GST-compliant invoice before processing the related claim.";
              if (text.includes("hotel")) return "Cap hotel reimbursement to the applicable policy limit.";
              if (text.includes("document") || text.includes("supporting")) return "Request missing supporting evidence before report generation.";
              return finding.recommendation || "Resolve the objection and retain reviewer notes with the report.";
            })
          )
        ];
  const documentsById = new Map(documents.map((document) => [String(document._id), document]));
  const extractedComparisonRows = buildExtractedComparisonRows(extractedData, documentsById);
  const fieldIssues = sectionConfig.flatMap((section) =>
    (extractedData[section.key] || []).flatMap((row, rowIndex) =>
      section.fields
        .map((field) => {
          const confidence = confidenceNumber(row.confidence);
          const missing = isMissingValue(row[field.name]);
          const lowConfidence = confidence !== null && confidence < 0.7;
          const corrected = Array.isArray(row.correctedFields) && row.correctedFields.includes(field.name);

          if (!missing && !lowConfidence && !corrected) return null;

          return {
            id: `${section.key}-${rowIndex}-${field.name}`,
            sectionKey: section.key,
            sectionTitle: section.title,
            rowIndex,
            fieldName: field.name,
            fieldLabel: field.label,
            value: row[field.name],
            confidence: row.confidence,
            source: sourceLabel(row),
            reason: missing ? "Missing" : corrected ? "Corrected" : "Low confidence"
          };
        })
        .filter(Boolean)
    )
  );
  const missingFields = fieldIssues.filter((issue) => issue.reason === "Missing");
  const lowConfidenceFields = fieldIssues.filter((issue) => issue.reason === "Low confidence");
  const correctedFields = fieldIssues.filter((issue) => issue.reason === "Corrected");
  const correctionRowsForSection = (sectionKey) => {
    const issueRowIndexes = new Set(fieldIssues.filter((issue) => issue.sectionKey === sectionKey).map((issue) => issue.rowIndex));

    return (extractedData[sectionKey] || [])
      .map((row, rowIndex) => ({ ...row, __rowIndex: rowIndex }))
      .filter((row) => row.sourceType === "Manual" || issueRowIndexes.has(row.__rowIndex));
  };

  return (
    <>
      <PageHeader
        title={audit?.auditId || "Financial Audit Details"}
        eyebrow="Financial audit"
        actions={
          <>
            <button
              type="button"
              onClick={runAllOcr}
              disabled={!documents.length || Boolean(batchRunning)}
              title={!documents.length ? "Upload documents before running OCR" : "Run OCR for all uploaded documents"}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              {batchRunning === "ocr" ? <Loader2 className="animate-spin" size={18} /> : <FileSearch size={18} />}
              {batchRunning === "ocr" ? "Queueing..." : "Queue OCR"}
            </button>
            <button
              type="button"
              onClick={runAllExtraction}
              disabled={!documents.some((document) => document.ocrText) || Boolean(batchRunning)}
              title={!documents.some((document) => document.ocrText) ? "Run OCR successfully before AI extraction" : "Run AI extraction for OCR-ready documents"}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              {batchRunning === "extraction" ? <Loader2 className="animate-spin" size={18} /> : <Bot size={18} />}
              {batchRunning === "extraction" ? "Extracting..." : "Run AI Extraction"}
            </button>
            <button
              type="button"
              onClick={runAuditCheck}
              disabled={!canRunAudit || rulesRunning}
              title={!canRunAudit ? "Save the review workspace before running audit checks" : "Run audit checks"}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {rulesRunning ? <Loader2 className="animate-spin" size={18} /> : <PlayCircle size={18} />}
              {rulesRunning ? "Running..." : "Run Audit"}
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
              to="/financial/reports"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={18} />
              Back to reports
            </Link>
          </>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading financial audit...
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
                    <p className="text-sm text-slate-500">Financial audit report identity and export actions.</p>
                  </div>
                </div>
              </div>
              <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-4">
                <SummaryItem label="Audit ID" value={audit.auditId} />
                <SummaryItem label="Audit Type" value={audit.auditType} />
                <SummaryItem label="Date" value={formatDateTime(audit.updatedAt || audit.createdAt)} />
                <SummaryItem label="Company / Branch" value={`${audit.companyName || "Not available"} / ${audit.branch || "Not available"}`} />
                <SummaryItem label="Person Name" value={audit.employeeName} />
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
              {audit.remarks ? (
                <div className="border-t border-slate-100 px-5 py-4">
                  <p className="text-sm leading-6 text-slate-700">{audit.remarks}</p>
                </div>
              ) : null}
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard label="Claimed Amount" value={currency.format(totalClaimed)} helper="Claimed value from audit rows" icon={ReceiptText} />
              <KpiCard label="Verified Amount" value={currency.format(totalVerified)} helper="Verified or calculated value" icon={CheckCircle2} />
              <KpiCard label="Objection Amount" value={currency.format(amountUnderObjection)} helper="Generated objection value" icon={AlertTriangle} />
              <KpiCard label="Recovery Amount" value={currency.format(recoveryAmount || amountUnderObjection)} helper="Suggested recoverable amount" icon={TrendingUp} />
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
            <ReportSection title="Uploaded Documents" helper="Uploaded evidence files with OCR status and confidence.">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["File name", "Document type", "OCR status", "Confidence", "View / Download"].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-5 py-8 text-center text-sm text-slate-500">
                          No uploaded documents found.
                        </td>
                      </tr>
                    ) : (
                      documents.map((document) => {
                        return (
                          <tr key={document._id}>
                            <td className="px-5 py-4 text-sm font-semibold text-slate-950">{document.fileName}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{document.documentType}</td>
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

            <ReportSection title="Extracted vs Corrected Data" helper="Field-level OCR or AI values compared with reviewer corrections.">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Field / Category", "OCR / AI value", "Corrected value", "Source", "Confidence", "Status"].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {extractedComparisonRows.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="px-5 py-8 text-center text-sm text-slate-500">
                          No extracted or corrected rows found.
                        </td>
                      </tr>
                    ) : (
                      extractedComparisonRows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{row.fieldCategory}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{row.originalValue}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{row.correctedValue}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{row.source}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-700">{row.confidence}</td>
                          <td className="px-5 py-4">
                            <Badge>{row.status}</Badge>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </ReportSection>

            <ReportSection title="Rule Comparison" helper="Stored company-rule comparison used to generate findings.">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Rule name", "Expected", "Actual", "Pass / Fail", "Severity", "Objection amount", "Recovery suggested"].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {findings.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="px-5 py-8 text-center text-sm text-slate-500">
                          No rule findings generated yet.
                        </td>
                      </tr>
                    ) : (
                      findings.map((finding) => (
                        <tr key={finding._id}>
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-950">{finding.policyName || finding.findingType}</p>
                            <p className="text-xs text-slate-500">{finding.ruleCode || finding.category}</p>
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-700">{getRuleExpected(finding)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{getRuleActual(finding)}</td>
                          <td className="px-5 py-4">
                            <Badge>{getFindingOutcome(finding)}</Badge>
                          </td>
                          <td className="px-5 py-4">
                            <Badge>{finding.severity || finding.riskLevel || "Low"}</Badge>
                          </td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{currency.format(toNumber(finding.difference))}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">
                            {currency.format(toNumber(finding.recoverySuggested ?? finding.difference))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </ReportSection>

            {findings.length > 0 ? (
              <ReportSection title="Objection Section" helper="Generated objections requiring recovery, correction, or evidence follow-up.">
                <div className="divide-y divide-slate-100">
                  {findings.map((finding) => (
                    <article key={finding._id} className="px-5 py-4">
                      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                        <div>
                          <h3 className="text-base font-semibold text-slate-950">{finding.findingType}</h3>
                          <p className="mt-1 text-sm leading-6 text-slate-600">{finding.reason || finding.aiExplanation || "Reason not available"}</p>
                        </div>
                        <Badge>{finding.riskLevel}</Badge>
                      </div>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        <SummaryItem label="Objection Amount" value={currency.format(toNumber(finding.difference))} />
                        <SummaryItem label="Recovery Suggested" value={currency.format(toNumber(finding.recoverySuggested ?? finding.difference))} />
                        <SummaryItem label="Source" value={finding.sourceSection || finding.sourceDocument?.documentType || "Not available"} />
                      </div>
                    </article>
                  ))}
                </div>
              </ReportSection>
            ) : null}

            <ReportSection title="Final Recommendation" helper="AI and rule-based explanation with auditor remarks.">
              <div className="space-y-4 p-5">
                <div className="rounded-md bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  {recommendation}
                </div>
                {reportRecommendations.map((item) => (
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
                    <h2 className="text-lg font-semibold text-slate-950">Uploaded Documents</h2>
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
                          No documents uploaded for this financial audit.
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
                <h2 className="text-lg font-semibold text-slate-950">Uploaded Documents Summary</h2>
                <p className="mt-2 text-sm text-slate-500">{documents.length} document records attached to this audit.</p>
                <div className="mt-4 space-y-2">
                  {documents.length === 0 ? (
                    <p className="text-sm text-slate-500">No uploaded documents.</p>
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
                <h2 className="text-lg font-semibold text-slate-950">Extracted Data Summary</h2>
                <p className="mt-2 text-sm text-slate-500">Editable OCR output captured across review sections.</p>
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
                <h2 className="text-lg font-semibold text-slate-950">Policy Check Summary</h2>
                <p className="mt-2 text-sm text-slate-500">
                  {findings.length} objectionable finding records generated from active financial rules.
                </p>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <span className="text-sm font-semibold text-slate-700">High Risk</span>
                    <span className="text-sm text-slate-500">{findings.filter((finding) => finding.riskLevel === "High").length}</span>
                  </div>
                  <div className="rounded-md bg-amber-50 px-3 py-3 text-sm leading-6 text-amber-900">{recommendation}</div>
                </div>
              </div>
            </section>
            <section className="space-y-4">
              {sectionConfig.map((config) => (
                <ExtractedDataPreviewSection key={config.key} config={config} rows={extractedData[config.key] || []} />
              ))}
            </section>
            </>
            ) : null}

            {activeTab === "Rule Comparison" ? (
            <>
            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-rose-50 text-rose-700">
                    <AlertTriangle size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Findings Summary</h2>
                    <p className="text-sm text-slate-500">Generated exceptions summarized before detailed review.</p>
                  </div>
                </div>
              </div>

              {findings.length === 0 ? (
                <div className="p-5">
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
                    No generated findings are available. If the review data is complete, this audit can be treated as clean after final confirmation.
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
                  {findings.map((finding) => (
                    <article key={finding._id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold text-slate-950">{finding.findingType}</h3>
                          <p className="mt-1 text-sm text-slate-500">{finding.category || "Uncategorized"}</p>
                        </div>
                        <Badge>{finding.riskLevel}</Badge>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <DetailItem label="Claimed" value={currency.format(finding.claimedValue || 0)} />
                        <DetailItem label="Verified" value={currency.format(finding.verifiedValue || 0)} />
                        <DetailItem label="Difference" value={currency.format(finding.difference || 0)} />
                      </div>
                      {finding.recommendation ? (
                        <p className="mt-4 rounded-md bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-700">
                          {finding.recommendation}
                        </p>
                      ) : null}
                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                        <span className="text-xs font-semibold uppercase text-slate-500">Status</span>
                        <Badge>{finding.status}</Badge>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            </>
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
                        Confirm or correct auto-filled OCR data before running the audit.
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

              <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-lg font-semibold text-slate-950">Fields Needing Review</h2>
                  <p className="text-sm text-slate-500">Only missing, low-confidence, and corrected OCR or AI fields are listed here.</p>
                </div>
                <div className="grid gap-3 p-5 md:grid-cols-3">
                  <SummaryItem label="Missing Fields" value={missingFields.length} />
                  <SummaryItem label="Low Confidence Fields" value={lowConfidenceFields.length} />
                  <SummaryItem label="Corrected Fields" value={correctedFields.length} />
                </div>
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        {["Section", "Field", "Current Value", "Source", "Confidence", "Reason"].map((heading) => (
                          <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fieldIssues.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="px-5 py-8 text-center text-sm text-slate-500">
                            No missing or low-confidence extracted fields were found. Use Add row below only if a document was not parsed.
                          </td>
                        </tr>
                      ) : (
                        fieldIssues.slice(0, 40).map((issue) => (
                          <tr key={issue.id}>
                            <td className="px-5 py-4 text-sm font-semibold text-slate-950">{issue.sectionTitle}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{issue.fieldLabel}</td>
                            <td className="px-5 py-4 text-sm text-slate-700">{valueText(issue.value)}</td>
                            <td className="px-5 py-4">
                              <Badge>{issue.source}</Badge>
                            </td>
                            <td className="px-5 py-4 text-sm font-semibold text-slate-700">{confidenceText(issue.confidence)}</td>
                            <td className="px-5 py-4">
                              <Badge>{issue.reason}</Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {sectionConfig.map((config) => (
                <ReviewWorkspaceSection
                  key={config.key}
                  config={config}
                  rows={correctionRowsForSection(config.key)}
                  onAdd={addManualRow}
                  onRemove={removeManualRow}
                  onChange={updateManualCell}
                />
              ))}
            </section>
            ) : null}

            {activeTab === "Rule Comparison" ? (
            <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                    <FileSearch size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Generated Objectionable Findings</h2>
                  <p className="text-sm text-slate-500">
                      {findings.length ? `${findings.length} auto-generated finding records available` : "No findings generated yet"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={runAuditCheck}
                  disabled={!canRunAudit || rulesRunning}
                  title={!canRunAudit ? "Save the review workspace before running audit checks" : "Run audit checks"}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {rulesRunning ? <Loader2 className="animate-spin" size={18} /> : <PlayCircle size={18} />}
                  {rulesRunning ? "Running checks..." : "Run Audit"}
                </button>
              </div>

              {ruleSummary ? (
                <div className="mt-5 grid gap-3 md:grid-cols-4">
                  <div className="rounded-md bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">Findings</p>
                    <p className="mt-1 text-xl font-semibold text-slate-950">{ruleSummary.totalFindings}</p>
                  </div>
                  <div className="rounded-md bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">Amount Under Objection</p>
                    <p className="mt-1 text-xl font-semibold text-slate-950">
                      {currency.format(ruleSummary.totalObjectionableAmount || 0)}
                    </p>
                  </div>
                  <div className="rounded-md bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">Risk Score</p>
                    <p className="mt-1 text-xl font-semibold text-slate-950">{ruleSummary.riskScore}/100</p>
                  </div>
                  <div className="rounded-md bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">Risk Band</p>
                    <p className="mt-1 text-xl font-semibold text-slate-950">{ruleSummary.riskBand}</p>
                  </div>
                </div>
              ) : null}

              <div className="mt-5 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Finding", "Category", "Claimed", "Verified", "Difference", "Risk", "Status"].map((heading) => (
                        <th key={heading} className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {findings.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="px-5 py-10 text-center text-sm text-slate-500">
                          Run audit checks after entering manual extracted data to generate objectionable findings.
                        </td>
                      </tr>
                    ) : (
                      findings.map((finding) => (
                        <tr key={finding._id}>
                          <td className="px-4 py-4">
                            <p className="font-semibold text-slate-950">{finding.findingType}</p>
                            <p className="max-w-xl text-sm leading-6 text-slate-500">{finding.reason}</p>
                            {finding.recommendation ? (
                              <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
                                Recommendation: {finding.recommendation}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-4 text-sm text-slate-700">{finding.category}</td>
                          <td className="px-4 py-4 text-sm text-slate-700">{currency.format(finding.claimedValue || 0)}</td>
                          <td className="px-4 py-4 text-sm text-slate-700">{currency.format(finding.verifiedValue || 0)}</td>
                          <td className="px-4 py-4 text-sm font-semibold text-slate-950">
                            {currency.format(finding.difference || 0)}
                          </td>
                          <td className="px-4 py-4">
                            <Badge>{finding.riskLevel}</Badge>
                          </td>
                          <td className="px-4 py-4">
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
