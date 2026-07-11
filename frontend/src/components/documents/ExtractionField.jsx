import { useState } from "react";
import { EvidenceViewer } from "./EvidenceViewer";
import { ExtractionConfidenceBadge } from "./ExtractionConfidenceBadge";

export const ExtractionField = ({ label, fieldPath, field, current, onCorrect, onEvidence }) => {
  const [editing, setEditing] = useState(false); const [value, setValue] = useState(current?.value ?? field?.value ?? "");
  if (!field && !current) return null;
  const save = async () => { await onCorrect(fieldPath, "correct_value", value); setEditing(false); };
  return <div className="rounded-md border border-slate-200 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold uppercase text-slate-500">{label}</span><ExtractionConfidenceBadge value={field?.confidence} /></div>
    {editing ? <div className="mt-2 flex gap-2"><input value={value ?? ""} onChange={(event) => setValue(event.target.value)} className="h-9 min-w-0 flex-1 rounded border border-slate-300 px-2 text-sm" /><button type="button" onClick={save} className="rounded bg-brand-700 px-3 text-xs font-semibold text-white">Save</button></div> : <p className="mt-1 break-words text-sm font-medium text-slate-900">{String(current?.value ?? field?.value ?? "Not found")}</p>}
    <p className="mt-1 text-[11px] text-slate-500">OCR/AI: {String(field?.rawValue ?? field?.value ?? "Not found")} · {current?.status || field?.status}</p>
    <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => setEditing(!editing)} className="text-xs font-semibold text-brand-700">Edit</button><button type="button" onClick={() => onCorrect(fieldPath, "mark_verified", field?.value)} className="text-xs font-semibold text-emerald-700">Verify</button><button type="button" onClick={() => onCorrect(fieldPath, "mark_not_present", null)} className="text-xs font-semibold text-slate-600">Not present</button><button type="button" onClick={() => onCorrect(fieldPath, "mark_unreadable", null)} className="text-xs font-semibold text-amber-700">Unreadable</button></div>
    <EvidenceViewer evidence={field?.evidenceReferences} onSelect={onEvidence} />
  </div>;
};

