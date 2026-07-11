import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  FileCheck2,
  FilePlus2,
  FileText,
  Loader2,
  Save,
  Trash2,
  UploadCloud
} from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { api } from "../services/api";

const auditTypes = [
  "Expense Claim Audit",
  "Invoice Audit",
  "Travel Audit",
  "Vendor Payment Audit",
  "Bank Reconciliation Audit"
];

const documentTypes = [
  "Expense Statement",
  "Hotel Bill",
  "Fuel Bill",
  "Toll / FASTag Statement",
  "Invoice",
  "Payment Proof",
  "Bank Statement",
  "Purchase Order",
  "GST Document",
  "Other Supporting Document"
];

const allowedFileExtensions = new Set(["pdf", "png", "jpg", "jpeg", "webp", "docx", "xlsx", "csv"]);
const allowedFileAccept = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv";
const allowedFileLabel = "PDF, PNG, JPG, JPEG, WEBP, DOCX, XLSX, CSV";
const maxUploadSizeMb = Number(import.meta.env.VITE_MAX_UPLOAD_SIZE_MB || 20);

const legalAuditTypes = [
  "Contract Audit",
  "License Audit",
  "Compliance Audit",
  "Legal Notice Audit",
  "Vendor Agreement Audit",
  "Employee Document Audit",
  "Data Privacy / DPDP Audit"
];

const legalDocumentTypes = [
  "Contract",
  "Agreement",
  "License",
  "Certificate",
  "Legal Notice",
  "Court Document",
  "NDA",
  "Employment Agreement",
  "Vendor Agreement",
  "Compliance Proof",
  "Policy Document",
  "Privacy Policy",
  "Other Legal Document"
];

const steps = [
  { id: 1, label: "Basic Details", icon: Building2 },
  { id: 2, label: "Upload Documents", icon: UploadCloud },
  { id: 3, label: "Review Documents", icon: FileCheck2 }
];

const initialForm = {
  companyName: "",
  branch: "",
  employeeName: "",
  department: "",
  claimMonth: "",
  auditType: auditTypes[0],
  remarks: ""
};

const initialLegalForm = {
  companyName: "",
  branch: "",
  department: "",
  legalAuditType: legalAuditTypes[0],
  responsiblePerson: "",
  period: "",
  remarks: ""
};

const formatBytes = (bytes) => {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const createClientId = () => {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
};

const validateUploadFile = (file) => {
  const extension = String(file.name || "").split(".").pop()?.toLowerCase() || "";

  if (!allowedFileExtensions.has(extension)) {
    return `${file.name}: .${extension || "unknown"} is not allowed. Allowed file types: ${[...allowedFileExtensions].join(", ")}.`;
  }

  if (file.size > maxUploadSizeMb * 1024 * 1024) {
    return `${file.name}: file is larger than ${maxUploadSizeMb}MB.`;
  }

  return "";
};

const Stepper = ({ currentStep }) => (
  <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <div className="grid gap-3 md:grid-cols-3">
      {steps.map((step) => {
        const Icon = step.icon;
        const isActive = step.id === currentStep;
        const isDone = step.id < currentStep;

        return (
          <div
            key={step.id}
            className={`flex min-h-14 items-center gap-3 rounded-md border px-3 ${
              isActive
                ? "border-brand-600 bg-brand-50 text-brand-900"
                : isDone
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-50 text-slate-500"
            }`}
          >
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-md ${
                isActive ? "bg-brand-700 text-white" : isDone ? "bg-emerald-600 text-white" : "bg-white text-slate-500"
              }`}
            >
              {isDone ? <Check size={18} /> : <Icon size={18} />}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase">Step {step.id}</p>
              <p className="text-sm font-semibold">{step.label}</p>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

const Field = ({ label, children, span = "" }) => (
  <label className={`block ${span}`}>
    <span className="text-sm font-medium text-slate-700">{label}</span>
    {children}
  </label>
);

const inputClass =
  "mt-1 h-11 w-full rounded-md border border-slate-300 px-3 text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

const textareaClass =
  "mt-1 min-h-28 w-full rounded-md border border-slate-300 px-3 py-3 text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

const GenericAuditPage = ({ type }) => (
  <>
    <PageHeader title={`New ${type} Audit`} eyebrow={`${type} audit intake`} />
    <div className="p-5 md:p-8">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
            <FilePlus2 size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-950">{type} audit intake</h2>
            <p className="text-sm text-slate-500">This workflow can be expanded separately.</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Audit title" span="md:col-span-2">
            <input className={inputClass} />
          </Field>
          <Field label="Department">
            <input className={inputClass} />
          </Field>
          <Field label="Audit period">
            <input className={inputClass} />
          </Field>
          <Field label="Remarks" span="md:col-span-2">
            <textarea className={textareaClass} />
          </Field>
        </div>
      </section>
    </div>
  </>
);

const LegalAuditWizard = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState(initialLegalForm);
  const [selectedDocumentType, setSelectedDocumentType] = useState(legalDocumentTypes[0]);
  const [documents, setDocuments] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const requiredMissing = useMemo(
    () =>
      ["companyName", "branch", "department", "legalAuditType", "responsiblePerson", "period"].some(
        (field) => !String(form[field] || "").trim()
      ),
    [form]
  );

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []);
    const failures = files.map(validateUploadFile).filter(Boolean);

    if (failures.length) {
      setError(failures.join(" "));
      return;
    }

    setError("");
    const nextFiles = files.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${createClientId()}`,
      file,
      documentType: selectedDocumentType
    }));

    setDocuments((current) => [...current, ...nextFiles]);
  };

  const removeDocument = (id) => {
    setDocuments((current) => current.filter((document) => document.id !== id));
  };

  const updateDocumentType = (id, documentType) => {
    setDocuments((current) =>
      current.map((document) => (document.id === id ? { ...document, documentType } : document))
    );
  };

  const goNext = () => {
    setError("");

    if (currentStep === 1 && requiredMissing) {
      setError("Complete all required legal audit details before continuing.");
      return;
    }

    setCurrentStep((step) => Math.min(step + 1, 3));
  };

  const goBack = () => {
    setError("");
    setCurrentStep((step) => Math.max(step - 1, 1));
  };

  const submit = async () => {
    setError("");

    if (requiredMissing) {
      setCurrentStep(1);
      setError("Complete all required legal audit details before submitting.");
      return;
    }

    setSubmitting(true);

    try {
      const { data } = await api.post("/legal-audits", {
        ...form,
        status: "Draft",
        riskScore: 0,
        finalStatus: "Clean"
      });

      const auditId = data.audit.auditId;

      for (const document of documents) {
        const payload = new FormData();
        payload.append("documentType", document.documentType);
        payload.append("documents", document.file);
        await api.post(`/legal-audits/${auditId}/documents`, payload);
      }

      navigate(`/legal/reports/${auditId}`);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to create legal audit");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="New Legal Audit"
        eyebrow="Legal audit intake"
        actions={
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {submitting ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
            {submitting ? "Submitting..." : "Submit audit"}
          </button>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        <Stepper currentStep={currentStep} />

        {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        {currentStep === 1 ? (
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <Building2 size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Basic Details</h2>
                <p className="text-sm text-slate-500">Capture scope, ownership, and legal review period.</p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Company Name">
                <input value={form.companyName} onChange={(event) => updateField("companyName", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Branch">
                <input value={form.branch} onChange={(event) => updateField("branch", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Department">
                <input value={form.department} onChange={(event) => updateField("department", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Legal Audit Type">
                <select value={form.legalAuditType} onChange={(event) => updateField("legalAuditType", event.target.value)} className={inputClass}>
                  {legalAuditTypes.map((auditType) => (
                    <option key={auditType}>{auditType}</option>
                  ))}
                </select>
              </Field>
              <Field label="Responsible Person">
                <input value={form.responsiblePerson} onChange={(event) => updateField("responsiblePerson", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Period">
                <input value={form.period} onChange={(event) => updateField("period", event.target.value)} className={inputClass} placeholder="Q1 FY 2025-26" />
              </Field>
              <Field label="Remarks" span="md:col-span-2 xl:col-span-3">
                <textarea value={form.remarks} onChange={(event) => updateField("remarks", event.target.value)} className={textareaClass} />
              </Field>
            </div>
          </section>
        ) : null}

        {currentStep === 2 ? (
          <section className="grid gap-6 xl:grid-cols-[360px_1fr]">
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                  <FileText size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">Document Type</h2>
                  <p className="text-sm text-slate-500">Choose a legal document type before selecting files.</p>
                </div>
              </div>
              <select value={selectedDocumentType} onChange={(event) => setSelectedDocumentType(event.target.value)} className={inputClass}>
                {legalDocumentTypes.map((documentType) => (
                  <option key={documentType}>{documentType}</option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                  <UploadCloud size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">Upload Legal Documents</h2>
                  <p className="text-sm text-slate-500">Files can be processed with OCR after the audit is created.</p>
                </div>
              </div>
              <label className="flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center hover:bg-white">
                <UploadCloud className="mb-3 text-brand-700" size={32} />
                <span className="font-semibold text-slate-800">Choose one or more documents</span>
                <span className="mt-1 text-sm text-slate-500">{allowedFileLabel} up to {maxUploadSizeMb}MB each</span>
                <span className="mt-3 rounded-md bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                  Current type: {selectedDocumentType}
                </span>
                <input type="file" multiple accept={allowedFileAccept} className="sr-only" onChange={(event) => addFiles(event.target.files)} />
              </label>
            </div>
          </section>
        ) : null}

        {currentStep === 3 ? (
          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-950">Review uploaded documents</h2>
              <p className="text-sm text-slate-500">Confirm legal document types before creating the audit.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {["File", "Document Type", "Size", "Action"].map((heading) => (
                      <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="px-5 py-10 text-center text-sm text-slate-500">
                        No documents selected. You can still submit the audit and upload documents later.
                      </td>
                    </tr>
                  ) : (
                    documents.map((document) => (
                      <tr key={document.id}>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-950">{document.file.name}</p>
                          <p className="text-sm text-slate-500">{document.file.type || "Unknown file type"}</p>
                        </td>
                        <td className="px-5 py-4">
                          <select
                            value={document.documentType}
                            onChange={(event) => updateDocumentType(document.id, event.target.value)}
                            className="h-10 min-w-64 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                          >
                            {legalDocumentTypes.map((documentType) => (
                              <option key={documentType}>{documentType}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-700">{formatBytes(document.file.size)}</td>
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => removeDocument(document.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Remove ${document.file.name}`}
                          >
                            <Trash2 size={17} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={goBack}
            disabled={currentStep === 1 || submitting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowLeft size={18} />
            Back
          </button>
          {currentStep < 3 ? (
            <button
              type="button"
              onClick={goNext}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
            >
              Continue
              <ArrowRight size={18} />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {submitting ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
              {submitting ? "Creating audit..." : "Create legal audit"}
            </button>
          )}
        </div>
      </div>
    </>
  );
};

export const NewAuditPage = ({ type }) => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState(initialForm);
  const [selectedDocumentType, setSelectedDocumentType] = useState(documentTypes[0]);
  const [documents, setDocuments] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const requiredMissing = useMemo(
    () =>
      ["companyName", "branch", "employeeName", "department", "claimMonth", "auditType"].some(
        (field) => !String(form[field] || "").trim()
      ),
    [form]
  );

  if (type === "Legal") {
    return <LegalAuditWizard />;
  }

  if (type !== "Financial") {
    return <GenericAuditPage type={type} />;
  }

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []);
    const failures = files.map(validateUploadFile).filter(Boolean);

    if (failures.length) {
      setError(failures.join(" "));
      return;
    }

    setError("");
    const nextFiles = files.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${createClientId()}`,
      file,
      documentType: selectedDocumentType
    }));

    setDocuments((current) => [...current, ...nextFiles]);
  };

  const removeDocument = (id) => {
    setDocuments((current) => current.filter((document) => document.id !== id));
  };

  const updateDocumentType = (id, documentType) => {
    setDocuments((current) =>
      current.map((document) => (document.id === id ? { ...document, documentType } : document))
    );
  };

  const goNext = () => {
    setError("");

    if (currentStep === 1 && requiredMissing) {
      setError("Complete all required basic details before continuing.");
      return;
    }

    setCurrentStep((step) => Math.min(step + 1, 3));
  };

  const goBack = () => {
    setError("");
    setCurrentStep((step) => Math.max(step - 1, 1));
  };

  const submit = async () => {
    setError("");

    if (requiredMissing) {
      setCurrentStep(1);
      setError("Complete all required basic details before submitting.");
      return;
    }

    setSubmitting(true);

    try {
      const { data } = await api.post("/financial-audits", {
        ...form,
        status: "Draft",
        totalClaimedAmount: 0,
        totalVerifiedAmount: 0,
        totalObjectionableAmount: 0,
        riskScore: 0,
        finalStatus: "Clean"
      });

      const auditId = data.audit.auditId;

      for (const document of documents) {
        const payload = new FormData();
        payload.append("documentType", document.documentType);
        payload.append("documents", document.file);
        await api.post(`/financial-audits/${auditId}/documents`, payload);
      }

      navigate(`/financial/reports/${auditId}`);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to create financial audit");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="New Financial Audit"
        eyebrow="Financial audit intake"
        actions={
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {submitting ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
            {submitting ? "Submitting..." : "Submit audit"}
          </button>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        <Stepper currentStep={currentStep} />

        {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        {currentStep === 1 ? (
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <Building2 size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Basic Details</h2>
                <p className="text-sm text-slate-500">Capture audit scope and claim ownership details.</p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Company Name">
                <input value={form.companyName} onChange={(event) => updateField("companyName", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Branch">
                <input value={form.branch} onChange={(event) => updateField("branch", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Employee Name">
                <input value={form.employeeName} onChange={(event) => updateField("employeeName", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Department">
                <input value={form.department} onChange={(event) => updateField("department", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Claim Month">
                <input type="month" value={form.claimMonth} onChange={(event) => updateField("claimMonth", event.target.value)} className={inputClass} />
              </Field>
              <Field label="Audit Type">
                <select value={form.auditType} onChange={(event) => updateField("auditType", event.target.value)} className={inputClass}>
                  {auditTypes.map((auditType) => (
                    <option key={auditType}>{auditType}</option>
                  ))}
                </select>
              </Field>
              <Field label="Remarks" span="md:col-span-2 xl:col-span-3">
                <textarea value={form.remarks} onChange={(event) => updateField("remarks", event.target.value)} className={textareaClass} />
              </Field>
            </div>
          </section>
        ) : null}

        {currentStep === 2 ? (
          <section className="grid gap-6 xl:grid-cols-[360px_1fr]">
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                  <FileText size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">Document Type</h2>
                  <p className="text-sm text-slate-500">Choose a type before selecting files.</p>
                </div>
              </div>
              <select
                value={selectedDocumentType}
                onChange={(event) => setSelectedDocumentType(event.target.value)}
                className={inputClass}
              >
                {documentTypes.map((documentType) => (
                  <option key={documentType}>{documentType}</option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                  <UploadCloud size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">Upload Documents</h2>
                  <p className="text-sm text-slate-500">Files can be processed with OCR after the audit is created.</p>
                </div>
              </div>
              <label className="flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center hover:bg-white">
                <UploadCloud className="mb-3 text-brand-700" size={32} />
                <span className="font-semibold text-slate-800">Choose one or more documents</span>
                <span className="mt-1 text-sm text-slate-500">{allowedFileLabel} up to {maxUploadSizeMb}MB each</span>
                <span className="mt-3 rounded-md bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                  Current type: {selectedDocumentType}
                </span>
                <input type="file" multiple accept={allowedFileAccept} className="sr-only" onChange={(event) => addFiles(event.target.files)} />
              </label>
            </div>
          </section>
        ) : null}

        {currentStep === 3 ? (
          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-950">Review uploaded documents</h2>
              <p className="text-sm text-slate-500">Confirm document types before creating the audit.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {["File", "Document Type", "Size", "Action"].map((heading) => (
                      <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="px-5 py-10 text-center text-sm text-slate-500">
                        No documents selected. You can still submit the audit and upload documents later.
                      </td>
                    </tr>
                  ) : (
                    documents.map((document) => (
                      <tr key={document.id}>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-950">{document.file.name}</p>
                          <p className="text-sm text-slate-500">{document.file.type || "Unknown file type"}</p>
                        </td>
                        <td className="px-5 py-4">
                          <select
                            value={document.documentType}
                            onChange={(event) => updateDocumentType(document.id, event.target.value)}
                            className="h-10 min-w-64 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                          >
                            {documentTypes.map((documentType) => (
                              <option key={documentType}>{documentType}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-700">{formatBytes(document.file.size)}</td>
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => removeDocument(document.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Remove ${document.file.name}`}
                          >
                            <Trash2 size={17} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={goBack}
            disabled={currentStep === 1 || submitting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowLeft size={18} />
            Back
          </button>
          {currentStep < 3 ? (
            <button
              type="button"
              onClick={goNext}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
            >
              Continue
              <ArrowRight size={18} />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {submitting ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
              {submitting ? "Creating audit..." : "Create audit"}
            </button>
          )}
        </div>
      </div>
    </>
  );
};
