import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { LockKeyhole, Scale, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export const LoginPage = () => {
  const { initializing, isAuthenticated, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");

  const from = location.state?.from?.pathname || "/dashboard";

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm">
          Checking session...
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    try {
      await login(form);
      navigate(from, { replace: true });
    } catch (loginError) {
      setError(loginError.message);
    }
  };

  return (
    <div className="grid min-h-screen bg-slate-950 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="flex min-h-[40vh] items-center bg-[linear-gradient(135deg,#0f172a_0%,#164e63_54%,#134e4a_100%)] px-6 py-10 text-white lg:min-h-screen lg:px-14">
        <div className="max-w-2xl">
          <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-md bg-white/12 ring-1 ring-white/20">
            <Scale size={30} />
          </div>
          <p className="mb-4 text-sm font-semibold uppercase text-cyan-100">Enterprise Audit Suite</p>
          <h1 className="max-w-xl text-4xl font-semibold leading-tight md:text-5xl">
            Audit Portal
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-cyan-50">
            Manage financial and legal audit workflows, evidence documents, objectionable data, roles,
            and report generation from one controlled workspace.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {["JWT Auth", "Role Access", "PDF Reports"].map((item) => (
              <div key={item} className="rounded-md border border-white/15 bg-white/10 px-4 py-3 text-sm">
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-slate-100 px-5 py-10">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-panel">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-md bg-brand-700 text-white">
              <ShieldCheck size={23} />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-950">Sign in</h2>
              <p className="text-sm text-slate-500">Use your audit portal account</p>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Password</span>
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>

            {error ? <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-700 px-4 font-semibold text-white transition hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              <LockKeyhole size={18} />
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-6 rounded-md bg-slate-50 p-3 text-sm text-slate-600">
            <p className="font-semibold text-slate-800">Account required</p>
            <p className="mt-1">Use credentials provisioned by an administrator.</p>
          </div>
        </div>
      </section>
    </div>
  );
};
