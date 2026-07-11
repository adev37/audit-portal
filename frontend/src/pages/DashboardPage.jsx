import {
  AlertTriangle,
  BadgeIndianRupee,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileSearch,
  FileText,
  FolderClock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  XCircle
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { useGetDashboardStatsQuery } from "../store/api/auditApi";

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

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const emptyDashboard = {
  cards: {
    totalFinancialAudits: 0,
    totalLegalAudits: 0,
    reportsGenerated: 0,
    cleanReports: 0,
    objectionFound: 0,
    totalClaimedAmount: 0,
    totalObjectionAmount: 0,
    totalRecoverySuggested: 0,
    highRiskAudits: 0,
    ocrFailedDocuments: 0,
    pendingManualReview: 0
  },
  recentReports: [],
  cache: {
    hit: false,
    ttlSeconds: 0,
    generatedAt: ""
  }
};

const MetricCard = ({ label, value, helper, icon: Icon, tone = "brand" }) => {
  const toneClass = {
    brand: "bg-brand-50 text-brand-700",
    emerald: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    rose: "bg-rose-50 text-rose-700",
    slate: "bg-slate-100 text-slate-700"
  }[tone];

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-md ${toneClass}`}>
        <Icon size={19} />
      </div>
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
      <p className="mt-1 min-h-5 text-sm text-slate-500">{helper}</p>
    </article>
  );
};

const EmptyState = () => (
  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md bg-white text-slate-500">
      <FileSearch size={22} />
    </div>
    <p className="mt-3 text-sm font-semibold text-slate-800">No recent reports yet</p>
    <p className="mt-1 text-sm text-slate-500">Reports appear after rules comparison or report export.</p>
  </div>
);

const RecentReports = ({ reports }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h2 className="text-lg font-semibold text-slate-950">Recent Reports</h2>
        <p className="text-sm text-slate-500">Latest financial and legal report activity.</p>
      </div>
      <div className="flex gap-2">
        <Link to="/financial/reports" className="text-sm font-semibold text-brand-700 hover:text-brand-900">
          Financial
        </Link>
        <span className="text-slate-300">/</span>
        <Link to="/legal/reports" className="text-sm font-semibold text-brand-700 hover:text-brand-900">
          Legal
        </Link>
      </div>
    </div>
    <div className="overflow-x-auto">
      {reports.length === 0 ? (
        <div className="p-5">
          <EmptyState />
        </div>
      ) : (
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {["Audit ID", "Type", "Company / Branch", "Owner", "Date", "Status", "Risk"].map((heading) => (
                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {reports.map((report) => {
              const isLegal = report.auditCategory === "Legal" || report.legalAuditType;
              const path = isLegal ? `/legal/reports/${report.auditId}` : `/financial/reports/${report.auditId}`;

              return (
                <tr key={`${report.auditId}-${report.updatedAt || report.createdAt}`}>
                  <td className="px-5 py-4">
                    <Link to={path} className="font-semibold text-brand-700 hover:text-brand-900">
                      {report.auditId}
                    </Link>
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-700">{report.auditType || report.legalAuditType || "Audit"}</td>
                  <td className="px-5 py-4">
                    <p className="text-sm font-semibold text-slate-900">{report.companyName || "Not available"}</p>
                    <p className="text-sm text-slate-500">{report.branch || "Not available"}</p>
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-700">
                    {report.employeeName || report.responsiblePerson || report.createdBy?.name || "Unassigned"}
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-700">{formatDate(report.updatedAt || report.createdAt)}</td>
                  <td className="px-5 py-4">
                    <Badge>{report.status || "Draft"}</Badge>
                  </td>
                  <td className="px-5 py-4">
                    <Badge>{report.finalStatus || "Clean"}</Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  </section>
);

export const DashboardPage = () => {
  const { data, error, isLoading, isFetching, refetch } = useGetDashboardStatsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    refetchOnReconnect: true
  });

  const dashboard = data?.dashboard || emptyDashboard;
  const cards = dashboard.cards || emptyDashboard.cards;
  const reports = dashboard.recentReports || [];
  const cache = dashboard.cache || emptyDashboard.cache;

  const metricCards = [
    {
      label: "Total Financial Audits",
      value: toNumber(cards.totalFinancialAudits),
      helper: "Financial audit records",
      icon: FileText
    },
    {
      label: "Total Legal Audits",
      value: toNumber(cards.totalLegalAudits),
      helper: "Legal audit records",
      icon: FileCheck2
    },
    {
      label: "Reports Generated",
      value: toNumber(cards.reportsGenerated),
      helper: "Exported final reports",
      icon: ClipboardCheck,
      tone: "emerald"
    },
    {
      label: "Clean Reports",
      value: toNumber(cards.cleanReports),
      helper: "Audits without findings",
      icon: CheckCircle2,
      tone: "emerald"
    },
    {
      label: "Objection Found",
      value: toNumber(cards.objectionFound),
      helper: "Audits with objection or risk",
      icon: AlertTriangle,
      tone: "amber"
    },
    {
      label: "Total Claimed Amount",
      value: currency.format(cards.totalClaimedAmount || 0),
      helper: "Financial claims submitted",
      icon: BadgeIndianRupee
    },
    {
      label: "Total Objection Amount",
      value: currency.format(cards.totalObjectionAmount || 0),
      helper: "Amount under objection",
      icon: AlertTriangle,
      tone: "amber"
    },
    {
      label: "Recovery Suggested",
      value: currency.format(cards.totalRecoverySuggested || 0),
      helper: "Suggested recovery value",
      icon: TrendingUp,
      tone: "rose"
    },
    {
      label: "High Risk Audits",
      value: toNumber(cards.highRiskAudits),
      helper: "High risk score or status",
      icon: ShieldCheck,
      tone: "rose"
    },
    {
      label: "OCR Failed Documents",
      value: toNumber(cards.ocrFailedDocuments),
      helper: "Documents needing OCR action",
      icon: XCircle,
      tone: "rose"
    },
    {
      label: "Pending Manual Review",
      value: toNumber(cards.pendingManualReview),
      helper: "Extracted/uploaded audits awaiting review",
      icon: FolderClock,
      tone: "slate"
    },
    {
      label: "Total Audit Volume",
      value: toNumber(cards.totalFinancialAudits) + toNumber(cards.totalLegalAudits),
      helper: "Financial plus legal audits",
      icon: Building2,
      tone: "slate"
    }
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        eyebrow="Cached stats"
        actions={
          <button
            type="button"
            onClick={refetch}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={isFetching ? "animate-spin" : ""} size={18} />
            Refresh
          </button>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
            Dashboard stats could not be loaded.
          </div>
        ) : null}

        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-5 py-4 text-sm text-slate-500 shadow-sm md:flex-row md:items-center md:justify-between">
          <span>
            Stats cache: {cache.hit ? "served from cache" : "fresh"} · TTL {cache.ttlSeconds || 0}s
          </span>
          <span>Generated {formatDate(cache.generatedAt)}</span>
        </div>

        {isLoading ? (
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 12 }).map((_, index) => (
              <div key={index} className="h-36 animate-pulse rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                <div className="h-10 w-10 rounded-md bg-slate-100" />
                <div className="mt-5 h-4 w-28 rounded bg-slate-100" />
                <div className="mt-3 h-7 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </section>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {metricCards.map((card) => (
                <MetricCard key={card.label} {...card} />
              ))}
            </section>

            <RecentReports reports={reports} />
          </>
        )}
      </div>
    </>
  );
};
