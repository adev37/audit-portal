import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertOctagon, Archive, Download, Eye, FileCheck2, Loader2, Search, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../components/Badge";
import { ConfirmModal } from "../components/ConfirmModal";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { downloadFile } from "../utils/downloadFile";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const formatDate = (date) => {
  if (!date) return "Not assigned";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "Not assigned";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
};

const safeText = (value, fallback = "Not available") => {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
};

const SummaryCard = ({ label, value, helper }) => (
  <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
    <p className="text-sm font-medium text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    <p className="mt-1 min-h-5 text-sm text-slate-500">{helper}</p>
  </article>
);

const EmptyRow = ({ message }) => (
  <tr>
    <td colSpan="9" className="px-5 py-10 text-center text-sm text-slate-500">
      {message}
    </td>
  </tr>
);

export const FinancialObjectionReportsPage = () => {
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [departmentFilter, setDepartmentFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionLoading, setActionLoading] = useState("");

  const isAdmin = user?.role === "Admin";

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await api.get("/audits/objection-reports", {
        params: {
          type: "Financial",
          page,
          limit,
          ...(query ? { search: query } : {}),
          ...(riskFilter !== "All" ? { risk: riskFilter } : {}),
          ...(statusFilter !== "All" ? { finalStatus: statusFilter } : {}),
          ...(departmentFilter !== "All" ? { department: departmentFilter } : {})
        }
      });
      setReports(data.data || data.reports || []);
      setPagination(data.pagination || null);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to load financial objection reports");
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, limit, page, query, riskFilter, statusFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const filterOptions = useMemo(
    () => ({
      risks: ["All", ...new Set(reports.map((report) => report.highestRisk).filter(Boolean))],
      statuses: ["All", ...new Set(reports.map((report) => report.finalStatus).filter(Boolean))],
      departments: ["All", ...new Set(reports.map((report) => report.department).filter(Boolean))]
    }),
    [reports]
  );

  const filteredReports = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return reports.filter((report) => {
      const matchesSearch =
        !needle ||
        [
          report.objectionReportId,
          report.auditId,
          report.employeeName,
          report.department,
          report.companyName,
          report.branch,
          report.finalStatus,
          report.highestRisk
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      const matchesRisk = riskFilter === "All" || report.highestRisk === riskFilter;
      const matchesStatus = statusFilter === "All" || report.finalStatus === statusFilter;
      const matchesDepartment = departmentFilter === "All" || report.department === departmentFilter;

      return matchesSearch && matchesRisk && matchesStatus && matchesDepartment;
    });
  }, [departmentFilter, query, reports, riskFilter, statusFilter]);

  const summary = useMemo(
    () => ({
      totalCases: reports.length,
      generatedCases: reports.filter((report) => report.finalStatus !== "Clean").length,
      amountUnderObjection: reports.reduce((total, report) => total + Number(report.amountUnderObjection || 0), 0),
      recoverySuggested: reports.reduce((total, report) => total + Number(report.recoverySuggested || 0), 0),
      highRiskCases: reports.filter((report) => report.highestRisk === "High" || report.finalStatus === "High Risk").length
    }),
    [reports]
  );

  const exportReport = async (auditId, format) => {
    setDownloading(`${auditId}-${format}`);
    setError("");

    try {
      await downloadFile(
        `/audits/objection-reports/${auditId}/report/${format}?type=Financial`,
        `${auditId}-financial-objection-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`);
    } finally {
      setDownloading("");
    }
  };

  const confirmReportAction = async () => {
    if (!confirmAction) return;

    setActionLoading(`${confirmAction.action}-${confirmAction.auditId}`);
    setError("");

    try {
      if (confirmAction.action === "delete") {
        await api.delete(`/financial-audits/${confirmAction.auditId}`);
      } else {
        await api.patch(`/financial-audits/${confirmAction.auditId}/archive`);
      }

      setConfirmAction(null);
      await loadReports();
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to ${confirmAction.action} report`);
    } finally {
      setActionLoading("");
    }
  };

  return (
    <>
      <PageHeader
        title="Financial Objection Reports"
        eyebrow="Objection reports"
        actions={
          <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            {filteredReports.length} visible / {reports.length} total
          </div>
        }
      />

      <div className="space-y-5 p-5 md:p-8">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <SummaryCard label="Total Reports" value={summary.totalCases} helper="All generated objection reports" />
          <SummaryCard label="Generated Reports" value={summary.generatedCases} helper="Reports with objection findings" />
          <SummaryCard label="Amount Under Objection" value={currency.format(summary.amountUnderObjection)} helper="Total objection value" />
          <SummaryCard label="Recovery Suggested" value={currency.format(summary.recoverySuggested)} helper="Potential recovery" />
          <SummaryCard label="High Risk Reports" value={summary.highRiskCases} helper="High priority reports" />
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 lg:grid-cols-[1fr_180px_180px_220px]">
            <div className="flex h-11 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-slate-500">
              <Search size={18} />
              <input
                value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
                className="w-full border-0 bg-transparent text-sm outline-none"
                placeholder="Search report, audit, employee, department"
              />
            </div>
            <select
              value={riskFilter}
              onChange={(event) => {
                setRiskFilter(event.target.value);
                setPage(1);
              }}
              className="h-11 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
            >
              {filterOptions.risks.map((risk) => (
                <option key={risk}>{risk}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              className="h-11 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
            >
              {filterOptions.statuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
            <select
              value={departmentFilter}
              onChange={(event) => {
                setDepartmentFilter(event.target.value);
                setPage(1);
              }}
              className="h-11 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
            >
              {filterOptions.departments.map((department) => (
                <option key={department}>{department}</option>
              ))}
            </select>
          </div>
        </section>

        {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-rose-50 text-rose-700">
                <AlertOctagon size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Objection Report Register</h2>
                <p className="text-sm text-slate-500">One report per parent audit, generated from objection findings.</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {[
                    "Objection Report ID",
                    "Parent Audit ID",
                    "Employee / Department",
                    "Total Findings",
                    "Amount Under Objection",
                    "Recovery Suggested",
                    "Highest Risk",
                    "Status",
                    "Actions"
                  ].map((heading) => (
                    <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <EmptyRow message="Loading financial objection reports..." />
                ) : filteredReports.length === 0 ? (
                  <EmptyRow message="No objection found for the selected financial audits." />
                ) : (
                  filteredReports.map((report) => (
                    <tr key={report.auditId}>
                      <td className="px-5 py-4 text-sm font-semibold text-brand-700">
                        <Link to={`/financial/objection-reports/${report.auditId}`}>{report.objectionReportId}</Link>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm font-semibold text-slate-950">{report.auditId}</p>
                        <p className="text-xs text-slate-500">{formatDate(report.latestFindingDate || report.createdAt)}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm font-semibold text-slate-800">{safeText(report.employeeName)}</p>
                        <p className="text-sm text-slate-500">{safeText(report.department)}</p>
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">{report.totalFindings || 0}</td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">{currency.format(report.amountUnderObjection || 0)}</td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">{currency.format(report.recoverySuggested || 0)}</td>
                      <td className="px-5 py-4">
                        <Badge>{report.highestRisk || "Clean"}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        <Badge>{report.finalStatus || "Generated"}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/financial/objection-reports/${report.auditId}`}
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye size={16} />
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => exportReport(report.auditId, "pdf")}
                            disabled={downloading === `${report.auditId}-pdf`}
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            <Download size={16} />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportReport(report.auditId, "excel")}
                            disabled={downloading === `${report.auditId}-excel`}
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            <FileCheck2 size={16} />
                            Excel
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ action: "archive", auditId: report.auditId })}
                            disabled={actionLoading === `archive-${report.auditId}`}
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            {actionLoading === `archive-${report.auditId}` ? <Loader2 className="animate-spin" size={16} /> : <Archive size={16} />}
                            Archive
                          </button>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ action: "delete", auditId: report.auditId })}
                              disabled={actionLoading === `delete-${report.auditId}`}
                              className="inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                            >
                              {actionLoading === `delete-${report.auditId}` ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                              Delete
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <PaginationControls
          pagination={pagination}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </div>
      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.action === "delete" ? "Delete report permanently?" : "Archive report?"}
        message={
          confirmAction?.action === "delete"
            ? `This permanently deletes audit ${confirmAction?.auditId}, its documents, jobs, and generated findings.`
            : `This archives audit ${confirmAction?.auditId} and removes it from the normal objection report list.`
        }
        confirmLabel={confirmAction?.action === "delete" ? "Delete" : "Archive"}
        tone={confirmAction?.action === "delete" ? "danger" : "default"}
        onConfirm={confirmReportAction}
        onCancel={() => setConfirmAction(null)}
      />
    </>
  );
};
