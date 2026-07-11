export const ExtractionConfidenceBadge = ({ value }) => {
  if (!Number.isFinite(value)) return <span className="text-xs text-slate-500">Confidence unavailable</span>;
  const tone = value >= 0.9 ? "bg-emerald-100 text-emerald-800" : value >= 0.7 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800";
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>{Math.round(value * 100)}% confidence</span>;
};

