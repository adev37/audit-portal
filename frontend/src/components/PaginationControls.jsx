const defaultPagination = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false
};

export const PaginationControls = ({ pagination = defaultPagination, onPageChange, onLimitChange }) => {
  const meta = { ...defaultPagination, ...(pagination || {}) };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
      <div>
        Page <span className="font-semibold text-slate-900">{meta.page}</span> of{" "}
        <span className="font-semibold text-slate-900">{meta.totalPages}</span>
        <span className="ml-2 text-slate-400">({meta.total} total)</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onLimitChange ? (
          <select
            value={meta.limit}
            onChange={(event) => onLimitChange(Number(event.target.value))}
            className="h-9 rounded-md border border-slate-300 px-2 text-sm font-semibold outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          >
            {[10, 20, 50, 100].map((limit) => (
              <option key={limit} value={limit}>
                {limit} / page
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          onClick={() => onPageChange(meta.page - 1)}
          disabled={!meta.hasPrevPage}
          className="h-9 rounded-md border border-slate-300 px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPageChange(meta.page + 1)}
          disabled={!meta.hasNextPage}
          className="h-9 rounded-md border border-slate-300 px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  );
};
