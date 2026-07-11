import { useEffect, useState } from "react";
import { Loader2, Plus, UserCog } from "lucide-react";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";

const initialForm = {
  name: "",
  email: "",
  password: "",
  role: "Auditor",
  status: "Active"
};

export const UsersPage = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const loadUsers = async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await api.get("/users", { params: { page, limit } });
      setUsers(data.data || data.users || []);
      setPagination(data.pagination || null);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === "Admin") {
      loadUsers();
    }
  }, [user?.role, page, limit]);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      await api.post("/users", form);
      setForm(initialForm);
      await loadUsers();
      showToast({ tone: "success", title: "User created", message: `${form.name} can now access the portal.` });
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to create user";
      setError(message);
      showToast({ tone: "error", title: "User creation failed", message });
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== "Admin") {
    return (
      <>
        <PageHeader title="Users" eyebrow="Access control" />
        <div className="p-5 md:p-8">
          <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-950">Admin access required</h2>
            <p className="mt-2 text-sm text-slate-500">Only Admin users can manage portal accounts.</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Users"
        eyebrow="Access control"
        actions={
          <button
            type="submit"
            form="create-user-form"
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {saving ? <Loader2 className="animate-spin" size={18} /> : <Plus size={18} />}
            {saving ? "Creating..." : "Create user"}
          </button>
        }
      />
      <div className="grid min-w-0 gap-6 p-5 md:p-8 xl:grid-cols-[360px_1fr]">
        <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
              <UserCog size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-950">Create account</h2>
              <p className="text-sm text-slate-500">Admin-only registration</p>
            </div>
          </div>

          <form id="create-user-form" onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Name</span>
              <input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Password</span>
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Role</span>
              <select
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              >
                <option>Admin</option>
                <option>Auditor</option>
                <option>Data Entry Operator</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Status</span>
              <select
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              >
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </label>
          </form>
        </section>

        <section className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <UserCog size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Role assignments</h2>
                <p className="text-sm text-slate-500">Admin, Auditor, and Data Entry Operator</p>
              </div>
            </div>
          </div>

          {error ? <p className="mx-5 mt-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {["Name", "Email", "Role", "Status"].map((heading) => (
                    <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="4" className="px-5 py-10 text-center text-sm text-slate-500">
                      Loading users...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="px-5 py-10 text-center text-sm text-slate-500">
                      No users found.
                    </td>
                  </tr>
                ) : (
                  users.map((account) => (
                    <tr key={account.email}>
                      <td className="px-5 py-4 font-semibold text-slate-950">{account.name}</td>
                      <td className="px-5 py-4 text-sm text-slate-700">{account.email}</td>
                      <td className="px-5 py-4 text-sm text-slate-700">{account.role}</td>
                      <td className="px-5 py-4">
                        <Badge>{account.status}</Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 p-4">
            <PaginationControls
              pagination={pagination}
              onPageChange={setPage}
              onLimitChange={(nextLimit) => {
                setLimit(nextLimit);
                setPage(1);
              }}
            />
          </div>
        </section>
      </div>
    </>
  );
};
