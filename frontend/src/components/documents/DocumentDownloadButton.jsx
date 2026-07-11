import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { documentRequestError, downloadDocument } from "../../services/documentApi";

export const DocumentDownloadButton = ({ document }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleDownload = async () => {
    setLoading(true);
    setError("");
    try {
      await downloadDocument(document);
    } catch (requestError) {
      setError(documentRequestError(requestError, "Unable to download this document."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleDownload}
        disabled={loading || !document?.accessId}
        title={error || "Download document"}
        aria-label={`Download ${document?.fileName || "document"}`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? <Loader2 className="animate-spin" size={16} /> : error ? <AlertTriangle size={16} /> : <Download size={16} />}
      </button>
      {error ? <span className="max-w-48 text-xs text-red-700" role="alert">{error}</span> : null}
    </span>
  );
};
