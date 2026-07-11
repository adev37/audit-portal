import { Link } from "react-router-dom";

export const NotFoundPage = () => (
  <div className="flex min-h-screen items-center justify-center bg-slate-100 px-5">
    <div className="max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center shadow-sm">
      <p className="text-sm font-semibold uppercase text-brand-700">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-950">Page not found</h1>
      <p className="mt-2 text-slate-500">The requested audit workspace page does not exist.</p>
      <Link
        to="/dashboard"
        className="mt-5 inline-flex h-10 items-center rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
      >
        Back to dashboard
      </Link>
    </div>
  </div>
);
