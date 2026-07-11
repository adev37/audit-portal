export const EvidenceViewer = ({ evidence = [], onSelect }) => evidence.length ? (
  <div className="mt-2 flex flex-wrap gap-1">{evidence.map((item, index) => <button type="button" key={`${item.pageNumber}-${index}`} onClick={() => onSelect?.(item)} className="rounded border border-slate-200 px-2 py-1 text-left text-[11px] text-slate-600 hover:bg-slate-50" title={item.text}>Page {item.pageNumber}: {String(item.text).slice(0, 55)}</button>)}</div>
) : <p className="mt-1 text-[11px] text-amber-700">No linked OCR evidence</p>;

