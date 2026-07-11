import { Bot, ChevronDown, ChevronUp, Loader2, RefreshCcw, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { correctExtractionField, extractionRequestError, getDocumentExtraction, retryExtractionJob, startDocumentExtraction } from "../../services/documentExtractionApi";
import { DocumentClassificationBadge } from "./DocumentClassificationBadge";
import { DynamicExtractionEditor } from "./DynamicExtractionEditor";
import { ExtractionConfidenceBadge } from "./ExtractionConfidenceBadge";

const terminal = new Set(["completed", "needs_review", "failed", "cancelled"]);
const label = (value) => String(value || "pending").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export const DocumentExtractionActions = ({ document }) => {
  const { user } = useAuth(); const [state, setState] = useState(null); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [open, setOpen] = useState(false); const timer = useRef(null);
  const canForce = ["Admin", "Auditor"].includes(user?.role);
  const stop = useCallback(() => { if (timer.current) window.clearTimeout(timer.current); timer.current = null; }, []);
  const refresh = useCallback(async () => { if (!document?.accessId) return null; const response = await getDocumentExtraction(document); setState(response); return response; }, [document]);
  const poll = useCallback((delay = 1000) => { stop(); timer.current = window.setTimeout(async () => { try { const response = await refresh(); if (response?.job && !terminal.has(response.job.status)) poll(1500); } catch (requestError) { setError(extractionRequestError(requestError)); } }, delay); }, [refresh, stop]);
  useEffect(() => { let mounted = true; refresh().then((response) => { if (mounted && response?.job && !terminal.has(response.job.status)) poll(); }).catch(() => {}); return () => { mounted = false; stop(); }; }, [refresh, poll, stop]);
  const run = async (force = false) => { if (busy) return; setBusy(true); setError(""); try { const response = await startDocumentExtraction(document, { force }); setState((current) => ({ ...current, job: response.job })); poll(300); } catch (requestError) { setError(extractionRequestError(requestError)); } finally { setBusy(false); } };
  const retry = async () => { if (!state?.job?.jobId || busy) return; setBusy(true); setError(""); try { await retryExtractionJob(state.job.jobId); poll(300); } catch (requestError) { setError(extractionRequestError(requestError)); } finally { setBusy(false); } };
  const correct = async (fieldPath, action, correctedValue) => { setError(""); try { const response = await correctExtractionField(state.result.id, { fieldPath, action, correctedValue, baseRevision: state.result.revision }); setState((current) => ({ ...current, result: response.result })); } catch (requestError) { setError(extractionRequestError(requestError, "Unable to save the correction.")); } };
  const active = ["queued", "processing"].includes(state?.job?.status);
  return <div className="min-w-[300px] space-y-2 rounded-lg border border-slate-200 bg-white p-3">
    <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${state?.job?.status === "failed" ? "bg-rose-100 text-rose-800" : state?.job?.status === "needs_review" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{label(state?.job?.stage || state?.extractionStatus)}</span><DocumentClassificationBadge classification={state?.classification} />{state?.result ? <ExtractionConfidenceBadge value={state.result.confidenceSummary?.overall} /> : null}</div>
    {active ? <p className="text-xs text-slate-600">Stage: {label(state.job.stage)}. No estimated percentage is shown.</p> : null}
    {state?.result ? <p className="text-xs text-slate-600">{label(state.result.extractionMethod)} · schema {state.result.schemaType} {state.result.schemaVersion} · provider {state.result.providerId || "not applicable"} · model {state.result.modelId || "not applicable"}</p> : null}
    {error || state?.job?.errorMessage ? <p className="text-xs text-rose-700" role="alert">{error || state.job.errorMessage}</p> : null}
    <div className="flex flex-wrap gap-2">
      {!active && !state?.result && state?.job?.status !== "failed" ? <button type="button" onClick={() => run(false)} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded bg-brand-700 px-3 text-sm font-semibold text-white disabled:bg-slate-400">{busy ? <Loader2 size={16} className="animate-spin" /> : <Bot size={16} />}Extract</button> : null}
      {state?.job?.status === "failed" ? <button type="button" onClick={retry} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded border px-3 text-sm font-semibold"><RefreshCcw size={15} />Retry</button> : null}
      {canForce && !active && state?.result ? <button type="button" onClick={() => run(true)} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded border px-3 text-sm font-semibold"><RotateCcw size={15} />Force re-extract</button> : null}
      {state?.result ? <button type="button" onClick={() => setOpen(!open)} className="inline-flex h-9 items-center gap-2 rounded border px-3 text-sm font-semibold">{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}Fields</button> : null}
    </div>
    {open && state?.result ? <div className="mt-3 max-h-[700px] overflow-auto border-t border-slate-200 pt-3"><DynamicExtractionEditor result={state.result} onCorrect={correct} onEvidence={(evidence) => setError(`Evidence is on page ${evidence.pageNumber}. Open the OCR result viewer to navigate to that page.`)} /></div> : null}
  </div>;
};
