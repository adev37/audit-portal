import { Loader2, PlayCircle, RefreshCcw, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  getDocumentProcessing,
  processingRequestError,
  retryDocumentProcessingJob,
  startDocumentProcessing
} from "../../services/documentProcessingApi";
import { DocumentProcessingStatus } from "./DocumentProcessingStatus";
import { OcrResultViewer } from "./OcrResultViewer";

const terminal = new Set(["completed", "failed", "cancelled"]);

export const DocumentProcessingActions = ({ document, onDocumentChange }) => {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef(null);
  const documentRef = useRef(document);
  const changeRef = useRef(onDocumentChange);
  const canForce = ["Admin", "Auditor"].includes(user?.role);

  useEffect(() => { documentRef.current = document; }, [document]);
  useEffect(() => { changeRef.current = onDocumentChange; }, [onDocumentChange]);

  const stopPolling = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const refresh = useCallback(async () => {
    if (!document?.accessId) return null;
    const response = await getDocumentProcessing(documentRef.current);
    setState(response);
    if (response.document) changeRef.current?.(response.document);
    return response;
  }, [document?.accessId]);

  const schedule = useCallback((delay = 1200) => {
    stopPolling();
    timerRef.current = window.setTimeout(async () => {
      try {
        const response = await refresh();
        if (response?.job && !terminal.has(response.job.status)) schedule(1500);
      } catch (requestError) {
        setError(processingRequestError(requestError, "Unable to refresh processing status."));
      }
    }, delay);
  }, [refresh, stopPolling]);

  useEffect(() => {
    let active = true;
    refresh().then((response) => {
      if (active && response?.job && !terminal.has(response.job.status)) schedule();
    }).catch(() => {});
    return () => { active = false; stopPolling(); };
  }, [document?.accessId, refresh, schedule, stopPolling]);

  const run = async (force = false) => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await startDocumentProcessing(document, { force });
      const response = await refresh();
      if (response?.job && !terminal.has(response.job.status)) schedule(500);
    } catch (requestError) {
      setError(processingRequestError(requestError));
    } finally { setBusy(false); }
  };

  const retry = async () => {
    if (!state?.job?.jobId || busy) return;
    setBusy(true); setError("");
    try {
      await retryDocumentProcessingJob(state.job.jobId);
      const response = await refresh();
      if (response?.job && !terminal.has(response.job.status)) schedule(500);
    } catch (requestError) { setError(processingRequestError(requestError, "Unable to retry processing.")); }
    finally { setBusy(false); }
  };

  const active = ["queued", "processing"].includes(state?.job?.status);
  return (
    <div className="min-w-[280px] space-y-2">
      <DocumentProcessingStatus state={state} fallbackDocument={document} />
      {error ? <p className="text-xs text-rose-700" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {!active && !state?.result && state?.job?.status !== "failed" ? <button type="button" onClick={() => run(false)} disabled={busy || !document?.accessId} className="inline-flex h-9 items-center gap-2 rounded-md bg-brand-700 px-3 text-sm font-semibold text-white disabled:bg-slate-400">{busy ? <Loader2 className="animate-spin" size={16} /> : <PlayCircle size={16} />}Process</button> : null}
        {state?.job?.status === "failed" ? <button type="button" onClick={retry} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold"><RefreshCcw size={16} />Retry</button> : null}
        {canForce && !active && (state?.result || state?.job?.status === "failed") ? <button type="button" onClick={() => run(true)} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold"><RotateCcw size={16} />Force reprocess</button> : null}
        {state?.result ? <OcrResultViewer document={document} result={state.result} /> : null}
      </div>
    </div>
  );
};
