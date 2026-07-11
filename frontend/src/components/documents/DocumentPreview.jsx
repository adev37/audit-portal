import { AlertTriangle, Eye, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { documentRequestError, fetchDocumentBlob } from "../../services/documentApi";

const previewableTypes = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "text/csv"]);

export const DocumentPreview = ({ document }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [objectUrl, setObjectUrl] = useState("");
  const [mimeType, setMimeType] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(
    () => () => {
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    },
    [objectUrl]
  );

  const close = () => {
    setOpen(false);
    if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    setObjectUrl("");
  };

  const handlePreview = async () => {
    setOpen(true);
    setLoading(true);
    setError("");

    try {
      const blob = await fetchDocumentBlob(document, "content");
      const detectedType = blob.type || document.detectedMimeType || document.mimeType || "application/octet-stream";
      setMimeType(detectedType);
      if (!previewableTypes.has(detectedType)) {
        setError("This file type cannot be previewed safely in the browser. Use Download instead.");
        return;
      }
      if (typeof window.URL?.createObjectURL !== "function") {
        setError("This browser does not support secure Blob previews. Use Download instead.");
        return;
      }
      setObjectUrl(window.URL.createObjectURL(blob));
    } catch (requestError) {
      setError(documentRequestError(requestError, "Unable to preview this document."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handlePreview}
        disabled={!document?.accessId}
        title="Preview document"
        aria-label={`Preview ${document?.fileName || "document"}`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Eye size={16} />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="flex h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="font-semibold text-slate-950">{document.fileName}</p>
                <p className="text-xs text-slate-500">Authenticated preview</p>
              </div>
              <button type="button" onClick={close} aria-label="Close preview" className="rounded-md p-2 text-slate-600 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-100 p-4">
              {loading ? <Loader2 className="animate-spin text-brand-700" size={30} /> : null}
              {!loading && error ? (
                <div className="max-w-lg rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
                  <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 shrink-0" size={18} /><span>{error}</span></div>
                </div>
              ) : null}
              {!loading && objectUrl && mimeType.startsWith("image/") ? (
                <img src={objectUrl} alt={document.fileName} className="max-h-full max-w-full object-contain" />
              ) : null}
              {!loading && objectUrl && !mimeType.startsWith("image/") ? (
                <iframe src={objectUrl} title={`Preview of ${document.fileName}`} className="h-full w-full rounded bg-white" />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
