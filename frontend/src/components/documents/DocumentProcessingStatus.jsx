import { AlertTriangle, CheckCircle2, Clock3, Loader2 } from "lucide-react";
import { DocumentQualityBadge } from "./DocumentQualityBadge";

const stageLabels = {
  queued: "Queued",
  analyzing: "Analyzing",
  extracting_native_text: "Extracting native text",
  rendering_pages: "Rendering pages",
  running_ocr: "Running OCR",
  parsing_office_document: "Parsing document structure",
  saving_result: "Saving result",
  completed: "Completed",
  needs_review: "Needs Review",
  failed: "Failed",
  cancelled: "Cancelled"
};

const percent = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "Not available";

export const DocumentProcessingStatus = ({ state, fallbackDocument }) => {
  const job = state?.job;
  const result = state?.result || state?.latestResult;
  const status = job?.status === "completed" ? (result?.status || "completed") : (job?.status || fallbackDocument?.processingStatus || "uploaded");
  const active = ["queued", "processing"].includes(job?.status);
  const failed = status === "failed";
  const review = status === "needs_review";
  const Icon = active ? Loader2 : failed || review ? AlertTriangle : status === "completed" ? CheckCircle2 : Clock3;

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Icon size={16} className={active ? "animate-spin text-brand-700" : failed ? "text-rose-700" : review ? "text-amber-700" : "text-emerald-700"} />
        <span className="font-semibold text-slate-900">{stageLabels[job?.stage] || stageLabels[status] || "Uploaded"}</span>
        {result?.requiresReview ? <span className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Review required</span> : null}
      </div>
      {result ? (
        <div className="flex flex-wrap gap-2">
          <span className="rounded bg-white px-2 py-1 text-xs text-slate-700">{result.processorType || "processor"}</span>
          <span className="rounded bg-white px-2 py-1 text-xs text-slate-700">{result.processingStrategy || "strategy unavailable"}</span>
          <span className="rounded bg-white px-2 py-1 text-xs text-slate-700">{result.pageCount ?? 0} page(s)</span>
          <span className="rounded bg-white px-2 py-1 text-xs text-slate-700">Confidence: {percent(result.overallConfidence)}</span>
          <DocumentQualityBadge score={result.qualityScore} />
        </div>
      ) : null}
      {(job?.errorMessage || fallbackDocument?.failureMessage) ? <p className="text-xs text-rose-700">{job?.errorMessage || fallbackDocument.failureMessage}</p> : null}
      {result?.warnings?.length ? (
        <ul className="space-y-1 text-xs text-amber-900">
          {result.warnings.slice(0, 4).map((warning, index) => <li key={`${warning.code}-${index}`}>{warning.message}</li>)}
        </ul>
      ) : null}
    </div>
  );
};
