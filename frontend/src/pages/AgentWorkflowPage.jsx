import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Bot,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  Workflow
} from "lucide-react";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { api } from "../services/api";

const workflowStages = [
  "Audit Created",
  "Documents Uploaded",
  "OCR Started",
  "OCR Completed",
  "AI Extraction Started",
  "AI Extraction Completed",
  "Manual Review Completed",
  "Rules Compared",
  "Findings Generated",
  "Report Generated",
  "PDF Exported",
  "Excel Exported"
];

const statusOptions = ["Pending", "Running", "Completed", "Failed"];

const stageIcons = {
  "Audit Created": ClipboardCheck,
  "Documents Uploaded": Upload,
  "OCR Started": FileText,
  "OCR Completed": FileText,
  "AI Extraction Started": Bot,
  "AI Extraction Completed": Bot,
  "Manual Review Completed": ClipboardCheck,
  "Rules Compared": Workflow,
  "Findings Generated": AlertCircle,
  "Report Generated": FileText,
  "PDF Exported": FileText,
  "Excel Exported": FileSpreadsheet
};

const statusClasses = {
  Completed: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Running: "border-blue-200 bg-blue-50 text-blue-700",
  Failed: "border-rose-200 bg-rose-50 text-rose-700",
  Pending: "border-slate-200 bg-slate-50 text-slate-600"
};

const formatDateTime = (value) => {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
};

const formatDuration = (durationMs) => {
  if (durationMs === null || durationMs === undefined) return "Not available";
  const seconds = Math.max(Math.round(durationMs / 1000), 0);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${remainingSeconds}s`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
};

const confidenceText = (value) => {
  if (value === "" || value === undefined || value === null) return "Not available";
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number <= 1 ? `${Math.round(number * 100)}%` : `${Math.round(number)}%`;
};

const getAuditLink = (workflow) =>
  workflow.auditCategory === "Financial"
    ? `/financial/reports/${workflow.auditId}`
    : `/legal/reports/${workflow.auditId}`;

const StageCard = ({ stage }) => {
  const Icon = stageIcons[stage.stage] || Workflow;
  const latestLogs = [...(stage.logs || [])].slice(-3).reverse();

  return (
    <article className={`rounded-lg border p-4 ${statusClasses[stage.status] || statusClasses.Pending}`}>
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/80">
          {stage.status === "Running" ? (
            <Loader2 className="animate-spin" size={18} />
          ) : stage.status === "Failed" ? (
            <AlertCircle size={18} />
          ) : stage.status === "Completed" ? (
            <CheckCircle2 size={18} />
          ) : (
            <Icon size={18} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-950">{stage.stage}</h3>
            <Badge>{stage.status}</Badge>
            {stage.retryAvailable ? <Badge>Retry available</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-slate-600">{stage.detail || "No details recorded."}</p>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-md bg-white/75 px-3 py-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Started At</p>
              <p className="mt-1 text-xs text-slate-700">{formatDateTime(stage.startedAt)}</p>
            </div>
            <div className="rounded-md bg-white/75 px-3 py-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Completed At</p>
              <p className="mt-1 text-xs text-slate-700">{formatDateTime(stage.completedAt)}</p>
            </div>
            <div className="rounded-md bg-white/75 px-3 py-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Duration</p>
              <p className="mt-1 text-xs text-slate-700">{formatDuration(stage.durationMs)}</p>
            </div>
            <div className="rounded-md bg-white/75 px-3 py-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Confidence</p>
              <p className="mt-1 text-xs text-slate-700">{confidenceText(stage.confidence)}</p>
            </div>
          </div>

          {stage.provider || stage.model ? (
            <div className="mt-3 rounded-md bg-white/75 px-3 py-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Provider / Model</p>
              <p className="mt-1 text-xs text-slate-700">
                {[stage.provider, stage.model].filter(Boolean).join(" / ") || "Not available"}
              </p>
            </div>
          ) : null}

          {stage.error ? (
            <div className="mt-3 rounded-md bg-rose-100 px-3 py-2 text-xs leading-5 text-rose-700">{stage.error}</div>
          ) : null}

          {stage.retryAvailable ? (
            <div className="mt-3">
              <span className="inline-flex h-8 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700">
                <RotateCcw size={14} />
                Retry from audit page
              </span>
            </div>
          ) : null}

          {latestLogs.length ? (
            <div className="mt-3 space-y-2">
              {latestLogs.map((log, index) => (
                <div key={`${log.createdAt}-${index}`} className="rounded-md bg-white/75 px-3 py-2">
                  <p className="text-xs leading-5 text-slate-700">{log.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(log.createdAt)}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
};

const WorkflowCard = ({ workflow }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-slate-950">{workflow.auditId}</h2>
          <Badge>{workflow.auditCategory}</Badge>
          <Badge>{workflow.status}</Badge>
          <Badge>{workflow.finalStatus}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-600">{workflow.title}</p>
        <p className="mt-1 text-sm text-slate-500">{workflow.subtitle}</p>
      </div>
      <Link
        to={getAuditLink(workflow)}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <Search size={17} />
        Open audit
      </Link>
    </div>

    <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
      {(workflow.stages || []).map((stage) => (
        <StageCard key={stage.stageKey || stage.stage} stage={stage} />
      ))}
    </div>
  </section>
);

export const AgentWorkflowPage = () => {
  const [workflows, setWorkflows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [category, setCategory] = useState("All");
  const [auditId, setAuditId] = useState("");
  const [status, setStatus] = useState("");
  const [stage, setStage] = useState("");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadWorkflows = async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");

    try {
      const { data } = await api.get("/ai-jobs/workflows", {
        params: {
          page,
          limit,
          ...(category !== "All" ? { auditType: category } : {}),
          ...(auditId ? { auditId } : {}),
          ...(status ? { status } : {}),
          ...(stage ? { stage } : {}),
          ...(date ? { date } : {})
        }
      });
      setWorkflows(data.data || data.workflows || []);
      setPagination(data.pagination || null);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to load agent workflows");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadWorkflows();
  }, [auditId, category, date, limit, page, stage, status]);

  const counts = useMemo(() => {
    const stages = workflows.flatMap((workflow) => workflow.stages || []);
    return {
      audits: workflows.length,
      running: stages.filter((item) => item.status === "Running").length,
      completed: stages.filter((item) => item.status === "Completed").length,
      failed: stages.filter((item) => item.status === "Failed").length
    };
  }, [workflows]);

  const resetFilters = () => {
    setAuditId("");
    setStatus("");
    setStage("");
    setDate("");
    setCategory("All");
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Agent Workflow"
        eyebrow="Operations"
        actions={
          <button
            type="button"
            onClick={() => loadWorkflows(true)}
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {refreshing ? <Loader2 className="animate-spin" size={18} /> : <RefreshCw size={18} />}
            Refresh
          </button>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <section className="grid gap-4 md:grid-cols-4">
          {[
            ["Audits", counts.audits],
            ["Running Stages", counts.running],
            ["Completed Stages", counts.completed],
            ["Failed Stages", counts.failed]
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
            </div>
          ))}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end">
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Audit ID</span>
              <input
                value={auditId}
                onChange={(event) => {
                  setAuditId(event.target.value);
                  setPage(1);
                }}
                placeholder="Search audit ID"
                className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Status</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              >
                <option value="">All statuses</option>
                {statusOptions.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Stage</span>
              <select
                value={stage}
                onChange={(event) => {
                  setStage(event.target.value);
                  setPage(1);
                }}
                className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              >
                <option value="">All stages</option>
                {workflowStages.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Date</span>
              <div className="relative mt-1">
                <Calendar className="pointer-events-none absolute left-3 top-2.5 text-slate-400" size={16} />
                <input
                  type="date"
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setPage(1);
                  }}
                  className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                />
              </div>
            </label>
            <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-1">
              {["All", "Financial", "Legal"].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setCategory(option);
                    setPage(1);
                  }}
                  className={`h-9 rounded px-3 text-sm font-semibold ${
                    category === option ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-950"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>
        </section>

        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading agent workflows...
          </div>
        ) : null}

        {!loading && workflows.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            No audit workflows available.
          </div>
        ) : null}

        <div className="space-y-5">
          {workflows.map((workflow) => (
            <WorkflowCard key={`${workflow.auditCategory}-${workflow.auditId}`} workflow={workflow} />
          ))}
        </div>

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
