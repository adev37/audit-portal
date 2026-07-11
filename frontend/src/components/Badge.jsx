import { normalizeAuditStatus } from "../utils/auditStatus";

const toneClasses = {
  Draft: "bg-slate-100 text-slate-700",
  "Documents Uploaded": "bg-sky-100 text-sky-800",
  "Review Completed": "bg-emerald-100 text-emerald-700",
  "Rules Compared": "bg-indigo-100 text-indigo-700",
  Resolved: "bg-emerald-100 text-emerald-700",
  Flagged: "bg-rose-100 text-rose-700",
  Open: "bg-rose-100 text-rose-700",
  Critical: "bg-rose-100 text-rose-700",
  High: "bg-orange-100 text-orange-700",
  Medium: "bg-amber-100 text-amber-800",
  Low: "bg-emerald-100 text-emerald-700",
  Active: "bg-emerald-100 text-emerald-700",
  Inactive: "bg-slate-100 text-slate-600",
  Uploaded: "bg-cyan-100 text-cyan-800",
  "OCR Completed": "bg-emerald-100 text-emerald-700",
  Generated: "bg-indigo-100 text-indigo-700",
  Pending: "bg-slate-100 text-slate-700",
  Running: "bg-blue-100 text-blue-800",
  Completed: "bg-emerald-100 text-emerald-700",
  Failed: "bg-rose-100 text-rose-700",
  Expired: "bg-rose-100 text-rose-700",
  Expiring: "bg-amber-100 text-amber-800",
  Clean: "bg-emerald-100 text-emerald-700",
  Extracted: "bg-cyan-100 text-cyan-800",
  "Report Generated": "bg-indigo-100 text-indigo-700",
  "Objection Found": "bg-orange-100 text-orange-700",
  "Issue Found": "bg-orange-100 text-orange-700",
  "High Risk": "bg-rose-100 text-rose-700",
  "Insufficient Documents": "bg-amber-100 text-amber-800"
};

export const Badge = ({ children }) => {
  const label = normalizeAuditStatus(children);

  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs font-semibold ${
        toneClasses[label] || "bg-cyan-100 text-cyan-800"
      }`}
    >
      {label}
    </span>
  );
};
