import { AlertTriangle, FileText, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { getDocumentProcessingPages, processingRequestError } from "../../services/documentProcessingApi";
import { DocumentPreview } from "./DocumentPreview";
import { DocumentQualityBadge } from "./DocumentQualityBadge";

const percent = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "Not available";

export const OcrResultViewer = ({ document, result }) => {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState([]);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !result?._id) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    getDocumentProcessingPages(document, { resultId: result._id, page: 1, limit: 100, includeEvidence: true })
      .then((response) => { if (active) { setPages(response.items || []); setSelected(0); } })
      .catch((requestError) => { if (active) setError(processingRequestError(requestError, "Unable to load OCR pages.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [document, open, result?._id]);

  const page = pages[selected];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={!result?._id} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
        <FileText size={16} /> OCR result
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div><h3 className="font-semibold text-slate-950">OCR V2 result</h3><p className="text-xs text-slate-500">{document.fileName}</p></div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close OCR result"><X size={18} /></button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-5 py-3">
              <span className="text-sm font-semibold text-slate-800">{result.processingStrategy}</span>
              <span className="text-xs text-slate-600">Confidence: {percent(result.overallConfidence)}</span>
              <DocumentQualityBadge score={result.qualityScore} />
              <DocumentPreview document={document} />
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-5">
              {loading ? <Loader2 className="animate-spin text-brand-700" /> : null}
              {error ? <p className="flex items-center gap-2 text-sm text-rose-700"><AlertTriangle size={16} />{error}</p> : null}
              {!loading && !error && pages.length ? (
                <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
                  <nav className="space-y-2" aria-label="OCR pages">
                    {pages.map((item, index) => (
                      <button key={item._id || item.pageNumber} type="button" onClick={() => setSelected(index)} className={`w-full rounded-md border px-3 py-2 text-left text-sm ${index === selected ? "border-brand-600 bg-brand-50" : "border-slate-200"}`}>
                        <span className="font-semibold">Page {item.pageNumber}</span><span className="block text-xs text-slate-500">{item.strategy} · {percent(item.confidence)}</span>
                      </button>
                    ))}
                  </nav>
                  <section className="space-y-3">
                    <div className="flex flex-wrap gap-2"><span className="text-sm font-semibold">{page.strategy}</span><span className="text-xs text-slate-600">Confidence: {percent(page.confidence)}</span><DocumentQualityBadge score={page.qualityScore} /></div>
                    {page.qualityIssues?.length ? <ul className="space-y-1 rounded-md bg-amber-50 p-3 text-xs text-amber-900">{page.qualityIssues.map((issue, index) => <li key={`${issue.code}-${index}`}><strong>{issue.code}:</strong> {issue.message}</li>)}</ul> : null}
                    <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-md bg-slate-950 p-4 text-sm text-slate-100">{page.text || "No readable text was detected on this page."}</pre>
                    <p className="text-xs text-slate-500">{page.blocks?.length || 0} block(s), {page.words?.length || 0} word evidence item(s). Coordinates use rendered-page pixels.</p>
                  </section>
                </div>
              ) : null}
              {!loading && !error && !pages.length ? <p className="text-sm text-slate-500">No page evidence is available.</p> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
