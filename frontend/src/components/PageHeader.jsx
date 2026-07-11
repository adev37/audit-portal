export const PageHeader = ({ title, eyebrow, actions }) => (
  <div className="flex flex-col gap-4 border-b border-slate-200 bg-white px-5 py-5 md:flex-row md:items-center md:justify-between md:px-8">
    <div>
      {eyebrow ? <p className="text-sm font-semibold uppercase text-brand-700">{eyebrow}</p> : null}
      <h1 className="mt-1 text-2xl font-semibold text-slate-950">{title}</h1>
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);
