const asPercent = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "Not available";

export const DocumentQualityBadge = ({ score, label = "Quality" }) => {
  const numeric = Number(score);
  const tone = !Number.isFinite(numeric)
    ? "bg-slate-100 text-slate-600"
    : numeric >= 0.8
      ? "bg-emerald-100 text-emerald-800"
      : numeric >= 0.6
        ? "bg-amber-100 text-amber-900"
        : "bg-rose-100 text-rose-800";
  return <span className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${tone}`}>{label}: {asPercent(score)}</span>;
};
