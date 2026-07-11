import { useEffect, useMemo, useState } from "react";
import { AlertOctagon, ArrowLeft, Download, Eye, FileSearch, Search } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { api } from "../services/api";
import { downloadFile } from "../utils/downloadFile";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const formatDate = (date) => {
  if (!date) return "Not available";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
};

const valueText = (value, isMoney = false) => {
  if (value === null || value === undefined || value === "") return "Not available";
  if (isMoney) return currency.format(Number(value || 0));
  return String(value);
};

const DetailItem = ({ label, value, badge = false }) => (
  <div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <div className="mt-1">
      {badge ? <Badge>{value || "Not available"}</Badge> : <p className="text-sm font-semibold text-slate-900">{value || "Not available"}</p>}
    </div>
  </div>
);

const SummaryCard = ({ label, value }) => (
  <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
    <p className="text-sm font-medium text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
  </article>
);

const EmptyRow = ({ colSpan, message }) => (
  <tr>
    <td colSpan={colSpan} className="px-5 py-10 text-center text-sm text-slate-500">
      {message}
    </td>
  </tr>
);

const exportPathForType = (type, auditId, format) =>
  `/audits/objection-reports/${auditId}/report/${format}?type=${encodeURIComponent(type)}`;

const reportBasePath = (type) => (type === "Legal" ? "/legal/objection-reports" : "/financial/objection-reports");
const parentReportPath = (type, auditId) => (type === "Legal" ? `/legal/reports/${auditId}` : `/financial/reports/${auditId}`);

const ObjectionReportsList = ({ type }) => {
  const isFinancial = type === "Financial";
  const [reports, setReports] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");

  useEffect(() => {
    const loadReports = async () => {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get("/audits/objection-reports", {
          params: {
            type,
            page,
            limit,
            ...(query ? { search: query } : {})
          }
        });
        setReports(data.data || data.reports || []);
        setPagination(data.pagination || null);
      } catch (apiError) {
        setError(apiError.response?.data?.message || `Unable to load ${type.toLowerCase()} objection reports`);
      } finally {
        setLoading(false);
      }
    };

    loadReports();
  }, [limit, page, query, type]);

  const filteredReports = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return reports;

    return reports.filter((report) =>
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
        .some((value) => String(value).toLowerCase().includes(needle))
    );
  }, [query, reports]);

  const summary = useMemo(
    () => ({
      totalReports: reports.length,
      totalFindings: reports.reduce((total, report) => total + Number(report.totalFindings || 0), 0),
      amountUnderObjection: reports.reduce((total, report) => total + Number(report.amountUnderObjection || 0), 0),
      recoverySuggested: reports.reduce((total, report) => total + Number(report.recoverySuggested || 0), 0),
      highRiskFindings: reports.reduce(
        (total, report) => total + Number(report.highRiskFindings || report.criticalIssues || 0),
        0
      )
    }),
    [reports]
  );

  const exportReport = async (auditId, format) => {
    setDownloading(`${auditId}-${format}`);
    setError("");

    try {
      await downloadFile(
        exportPathForType(type, auditId, format),
        `${auditId}-${type.toLowerCase()}-objection-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`);
    } finally {
      setDownloading("");
    }
  };

  return (
    <>
      <PageHeader
        title={`${type} Objection Reports`}
        eyebrow={`${type} audit`}
        actions={
          <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            {reports.length} reports
          </div>
        }
      />

      <div className="space-y-5 p-5 md:p-8">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard label="Total Objection Reports" value={summary.totalReports} />
          <SummaryCard label="Total Findings" value={summary.totalFindings} />
          <SummaryCard label="Amount Under Objection" value={currency.format(summary.amountUnderObjection)} />
          <SummaryCard label="Recovery Suggested" value={currency.format(summary.recoverySuggested)} />
          <SummaryCard label="High Risk Findings" value={summary.highRiskFindings} />
        </section>

        <div className="flex h-11 max-w-xl items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-slate-500">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="w-full border-0 bg-transparent text-sm outline-none"
            placeholder={`Search ${type.toLowerCase()} objection reports`}
          />
        </div>

        {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-rose-50 text-rose-700">
                <AlertOctagon size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Generated Objection Reports</h2>
                <p className="text-sm text-slate-500">One report per audit, generated from finding records.</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {[
                    "Objection Report ID",
                    "Audit ID",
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
                  <EmptyRow colSpan={9} message={`Loading ${type.toLowerCase()} objection reports...`} />
                ) : filteredReports.length === 0 ? (
                  <EmptyRow colSpan={9} message={`No objection found for the selected ${type.toLowerCase()} audits.`} />
                ) : (
                  filteredReports.map((report) => (
                    <tr key={report.auditId}>
                      <td className="px-5 py-4 text-sm font-semibold text-brand-700">
                        <Link to={`${reportBasePath(type)}/${report.auditId}`}>{report.objectionReportId}</Link>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm font-semibold text-slate-950">{report.auditId}</p>
                        <p className="text-xs text-slate-500">{formatDate(report.latestFindingDate || report.createdAt)}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm font-semibold text-slate-800">{isFinancial ? report.employeeName : report.department}</p>
                        <p className="text-sm text-slate-500">{isFinancial ? report.department : `${report.companyName} / ${report.branch}`}</p>
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">{report.totalFindings}</td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">
                        {currency.format(report.amountUnderObjection || 0)}
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-950">
                        {currency.format(report.recoverySuggested || 0)}
                      </td>
                      <td className="px-5 py-4">
                        <Badge>{report.highestRisk}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        <Badge>{report.finalStatus}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`${reportBasePath(type)}/${report.auditId}`}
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
                            Download PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportReport(report.auditId, "excel")}
                            disabled={downloading === `${report.auditId}-excel`}
                            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            <Download size={16} />
                            Export Excel
                          </button>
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
    </>
  );
};

const ObjectionReportDetail = ({ type, auditId }) => {
  const isFinancial = type === "Financial";
  const [payload, setPayload] = useState({ audit: null, report: null, summary: null, findings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");

  useEffect(() => {
    const loadReport = async () => {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get(`/audits/objection-reports/${auditId}`, { params: { type } });
        setPayload({
          audit: data.audit,
          report: data.report,
          summary: data.summary,
          findings: data.findings || []
        });
      } catch (apiError) {
        setError(apiError.response?.data?.message || `Unable to load ${type.toLowerCase()} objection report`);
      } finally {
        setLoading(false);
      }
    };

    loadReport();
  }, [auditId, type]);

  const exportReport = async (format) => {
    setDownloading(format);
    setError("");

    try {
      await downloadFile(
        exportPathForType(type, auditId, format),
        `${auditId}-${type.toLowerCase()}-objection-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
    } catch (apiError) {
      setError(apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`);
    } finally {
      setDownloading("");
    }
  };

  const { audit, report, summary, findings } = payload;
  const noObjection = error === "No objection found for this audit.";

  return (
    <>
      <PageHeader
        title={`${type} Objection Report Detail`}
        eyebrow={`${type} audit`}
        actions={
          <>
            <Link
              to={parentReportPath(type, auditId)}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
            >
              <FileSearch size={18} />
              View Parent {type} Report
            </Link>
            {report ? (
              <>
                <button
                  type="button"
                  onClick={() => exportReport("pdf")}
                  disabled={Boolean(downloading)}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download size={18} />
                  {downloading === "pdf" ? "Preparing..." : "Download PDF"}
                </button>
                <button
                  type="button"
                  onClick={() => exportReport("excel")}
                  disabled={Boolean(downloading)}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download size={18} />
                  {downloading === "excel" ? "Preparing..." : "Export Excel"}
                </button>
              </>
            ) : null}
            <Link
              to={reportBasePath(type)}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={18} />
              Back to reports
            </Link>
          </>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading {type.toLowerCase()} objection report...
          </div>
        ) : null}

        {error && !noObjection ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        {noObjection ? (
          <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-emerald-950">No objection found</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-800">
              This audit does not have generated objection findings. Use the parent {type.toLowerCase()} audit report for normal PDF or Excel export.
            </p>
            <Link
              to={parentReportPath(type, auditId)}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <FileSearch size={18} />
              View Parent {type} Report
            </Link>
          </section>
        ) : null}

        {report ? (
          <>
            <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-rose-50 text-rose-700">
                  <AlertOctagon size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">{report.objectionReportId}</h2>
                  <p className="text-sm text-slate-500">Generated from parent audit findings</p>
                </div>
              </div>
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
                <DetailItem label="Objection Report ID" value={report.objectionReportId} />
                <DetailItem label="Parent Audit ID" value={report.auditId} />
                <DetailItem label="Company / Branch" value={`${audit?.companyName || "Not available"} / ${audit?.branch || "Not available"}`} />
                <DetailItem
                  label="Employee / Department"
                  value={isFinancial ? `${audit?.employeeName || "Not available"} / ${audit?.department || "Not available"}` : audit?.department}
                />
                <DetailItem label="Generated Date" value={formatDate(report.createdAt || report.latestFindingDate)} />
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <SummaryCard label="Total Findings" value={summary?.totalFindings || 0} />
              <SummaryCard label="Amount Under Objection" value={currency.format(summary?.amountUnderObjection || 0)} />
              <SummaryCard label="Recovery Suggested" value={currency.format(summary?.recoverySuggested || 0)} />
              <SummaryCard label="Highest Risk" value={summary?.highestRisk || "Clean"} />
              <SummaryCard label="Final Status" value={summary?.finalStatus || "Not available"} />
            </section>

            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-lg font-semibold text-slate-950">Findings</h2>
                <p className="text-sm text-slate-500">Generated objection records for this audit.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      {[
                        "Date",
                        "Category",
                        "Issue",
                        "Claimed Amount",
                        "Verified Amount",
                        "Difference",
                        "Recovery Suggested",
                        "Risk Level",
                        "Objection Reason",
                        "Recommendation",
                        "Source Document"
                      ].map((heading) => (
                        <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {findings.length === 0 ? (
                      <EmptyRow colSpan={11} message={`No ${type.toLowerCase()} findings found for this objection report.`} />
                    ) : (
                      findings.map((finding) => (
                        <tr key={finding._id}>
                          <td className="px-5 py-4 text-sm text-slate-700">{formatDate(finding.date)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.category || "Not available"}</td>
                          <td className="max-w-xs px-5 py-4 font-semibold text-slate-950">{finding.issue || "Not available"}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{valueText(finding.claimedAmount, isFinancial)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{valueText(finding.verifiedAmount, isFinancial)}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{valueText(finding.difference, isFinancial)}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{valueText(finding.recoverySuggested, isFinancial)}</td>
                          <td className="px-5 py-4">
                            <Badge>{finding.riskLevel}</Badge>
                          </td>
                          <td className="max-w-md px-5 py-4 text-sm leading-6 text-slate-700">
                            {finding.objectionReason || "Not available"}
                          </td>
                          <td className="max-w-md px-5 py-4 text-sm leading-6 text-slate-700">
                            {finding.recommendation || "Not available"}
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.sourceDocument || "Not available"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </>
  );
};

export const ObjectionableDataPage = ({ type }) => {
  const { auditId } = useParams();

  if (auditId) {
    return <ObjectionReportDetail type={type} auditId={auditId} />;
  }

  return <ObjectionReportsList type={type} />;
};
