import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Download,
  FileCheck2,
  FileSearch,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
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
  <div className="rounded-md bg-slate-50 px-3 py-3">
    <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    <div className="mt-1">
      {badge ? <Badge>{value || "Not available"}</Badge> : <p className="text-sm font-semibold text-slate-900">{value || "Not available"}</p>}
    </div>
  </div>
);

const KpiCard = ({ label, value, helper }) => (
  <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
    <p className="text-sm font-medium text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    <p className="mt-1 min-h-5 text-sm text-slate-500">{helper}</p>
  </article>
);

const EmptyRow = ({ message }) => (
  <tr>
    <td colSpan="11" className="px-5 py-10 text-center text-sm text-slate-500">
      {message}
    </td>
  </tr>
);

export const FinancialObjectionReportDetailPage = () => {
  const { auditId } = useParams();
  const [payload, setPayload] = useState({ audit: null, report: null, summary: null, findings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");

  useEffect(() => {
    const loadReport = async () => {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get(`/audits/objection-reports/${auditId}`, { params: { type: "Financial" } });
        setPayload({
          audit: data.audit,
          report: data.report,
          summary: data.summary,
          findings: data.findings || []
        });
      } catch (apiError) {
        setError(apiError.response?.data?.message || "Unable to load financial objection report");
      } finally {
        setLoading(false);
      }
    };

    loadReport();
  }, [auditId]);

  const exportReport = async (format) => {
    setDownloading(format);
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

  const { audit, report, summary, findings } = payload;
  const generatedDate = report?.createdAt || report?.latestFindingDate || audit?.updatedAt || audit?.createdAt;
  const noObjection = error === "No objection found for this audit.";

  const timelineItems = useMemo(
    () => [
      {
        label: "Report generated",
        detail: report ? `${report.objectionReportId} generated from parent audit ${report.auditId}` : "Report generation pending"
      },
      {
        label: "Findings reviewed",
        detail: findings.length ? `${findings.length} finding${findings.length === 1 ? "" : "s"} available for review` : "No findings available"
      },
      {
        label: "Recovery suggested",
        detail: currency.format(summary?.recoverySuggested || 0)
      },
      {
        label: "Ready for export",
        detail: "PDF and Excel exports use the generated findings and recovery summary"
      }
    ],
    [findings.length, report, summary?.recoverySuggested]
  );

  return (
    <>
      <PageHeader
        title="Financial Objection Report"
        eyebrow="Objection report"
        actions={
          <>
            <Link
              to={`/financial/reports/${auditId}`}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
            >
              <FileSearch size={18} />
              View Parent Financial Report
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
                  <FileCheck2 size={18} />
                  {downloading === "excel" ? "Preparing..." : "Export Excel"}
                </button>
              </>
            ) : null}
            <Link
              to="/financial/objection-reports"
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
            Loading financial objection report...
          </div>
        ) : null}

        {error && !noObjection ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

        {noObjection ? (
          <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-emerald-950">No objection found</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-800">
              This audit does not have generated objection findings. Use the parent financial audit report for normal PDF or Excel export.
            </p>
            <Link
              to={`/financial/reports/${auditId}`}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <FileSearch size={18} />
              View Parent Financial Report
            </Link>
          </section>
        ) : null}

        {report ? (
          <>
            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-950">{report.objectionReportId}</h2>
                      <Badge>{summary?.finalStatus || report.finalStatus || "Generated"}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">Generated from parent financial audit findings.</p>
                  </div>
                </div>
              </div>
              <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-6">
                <DetailItem label="Objection Report ID" value={report.objectionReportId} />
                <DetailItem label="Parent Audit ID" value={report.auditId} />
                <DetailItem label="Company / Branch" value={`${audit?.companyName || "Not available"} / ${audit?.branch || "Not available"}`} />
                <DetailItem label="Employee / Department" value={`${audit?.employeeName || "Not available"} / ${audit?.department || "Not available"}`} />
                <DetailItem label="Generated Date" value={formatDate(generatedDate)} />
                <DetailItem label="Current Status" value={summary?.finalStatus || report.finalStatus || "Generated"} badge />
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
              <KpiCard label="Total Findings" value={summary?.totalFindings || 0} helper="Generated finding count" />
              <KpiCard label="Amount Under Objection" value={currency.format(summary?.amountUnderObjection || 0)} helper="Total objection value" />
              <KpiCard label="Recovery Suggested" value={currency.format(summary?.recoverySuggested || 0)} helper="Suggested recovery value" />
              <KpiCard label="Highest Risk" value={summary?.highestRisk || "Clean"} helper="Top severity on report" />
            </section>

            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-lg font-semibold text-slate-950">Findings Cards</h2>
                <p className="text-sm text-slate-500">Each objection summarized for direct report review.</p>
              </div>
              {findings.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">No findings are linked to this report yet.</div>
              ) : (
                <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
                  {findings.map((finding) => (
                    <article key={finding._id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold text-slate-950">{finding.issue || "Objection finding"}</h3>
                          <p className="mt-1 text-sm text-slate-500">{finding.category || "Uncategorized"}</p>
                        </div>
                        <Badge>{finding.riskLevel}</Badge>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <DetailItem label="Claimed Amount" value={valueText(finding.claimedAmount, true)} />
                        <DetailItem label="Verified Amount" value={valueText(finding.verifiedAmount, true)} />
                        <DetailItem label="Difference" value={valueText(finding.difference, true)} />
                        <DetailItem label="Recovery Suggested" value={valueText(finding.recoverySuggested, true)} />
                      </div>
                      <div className="mt-4 space-y-3">
                        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-700">
                          {finding.objectionReason || "Objection reason not available"}
                        </p>
                        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900">
                          {finding.recommendation || "Recommendation not available"}
                        </p>
                        <p className="text-sm font-semibold text-slate-600">Source: {finding.sourceDocument || "Not available"}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="grid gap-4 xl:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm xl:col-span-3">
                <h2 className="text-lg font-semibold text-slate-950">Report Timeline</h2>
                <div className="mt-4 space-y-3">
                  {timelineItems.map((item) => (
                    <div key={item.label} className="flex gap-3 rounded-md bg-slate-50 px-3 py-3">
                      <div className="mt-1 h-2.5 w-2.5 rounded-full bg-brand-700" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                        <p className="text-sm leading-5 text-slate-500">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </section>

            <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-lg font-semibold text-slate-950">Findings Table</h2>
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
                      <EmptyRow message="No financial findings found for this objection report." />
                    ) : (
                      findings.map((finding) => (
                        <tr key={finding._id}>
                          <td className="px-5 py-4 text-sm text-slate-700">{formatDate(finding.date)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{finding.category || "Not available"}</td>
                          <td className="max-w-xs px-5 py-4 font-semibold text-slate-950">{finding.issue || "Not available"}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{valueText(finding.claimedAmount, true)}</td>
                          <td className="px-5 py-4 text-sm text-slate-700">{valueText(finding.verifiedAmount, true)}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{valueText(finding.difference, true)}</td>
                          <td className="px-5 py-4 text-sm font-semibold text-slate-950">{valueText(finding.recoverySuggested, true)}</td>
                          <td className="px-5 py-4">
                            <Badge>{finding.riskLevel}</Badge>
                          </td>
                          <td className="max-w-md px-5 py-4 text-sm leading-6 text-slate-700">{finding.objectionReason || "Not available"}</td>
                          <td className="max-w-md px-5 py-4 text-sm leading-6 text-slate-700">{finding.recommendation || "Not available"}</td>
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
