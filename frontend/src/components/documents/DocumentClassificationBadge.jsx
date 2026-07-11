export const DocumentClassificationBadge = ({ classification }) => {
  if (!classification) return <span className="text-xs text-slate-500">Not classified</span>;
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${classification.requiresReview ? "bg-amber-100 text-amber-800" : "bg-indigo-100 text-indigo-800"}`}>{classification.documentType?.replaceAll("_", " ")} · {Math.round((classification.confidence || 0) * 100)}%</span>;
};

