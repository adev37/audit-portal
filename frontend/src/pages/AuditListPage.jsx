import { useMemo, useState } from "react";
import { Eye, FileSpreadsheet, FileText, Plus, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { useToast } from "../context/ToastContext";
import { useGetFinancialAuditsQuery, useGetLegalAuditsQuery } from "../store/api/auditApi";
import { downloadFile } from "../utils/downloadFile";

const statusOptions = ["Draft", "Documents Uploaded", "Extracted", "Review Completed", "Rules Compared", "Report Generated"];
const riskOptions = ["Clean", "Objection Found", "High Risk", "Insufficient Documents"];
const financialAuditTypes = ["Travel Expense", "Vendor Invoice", "Petty Cash", "Fuel", "Toll", "Hotel", "General Financial"];
const legalAuditTypes = [
  "Contract Audit",
  "License Audit",
  "Compliance Audit",
  "Legal Notice Audit",
  "Vendor Agreement Audit",
  "Employee Document Audit",
  "Data Privacy / DPDP Audit"
];
const pageSizeOptions = [10, 20, 50, 100];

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

const amountText = (value) => currency.format(toNumber(value));

const textValue = (...values) => values.find((value) => value !== undefined && value !== null && String(value).trim() !== "") || "Not available";

const riskScoreText = (audit) => {
  const score = Number(audit?.riskScore);
  return Number.isFinite(score) ? `${score}/100` : "0/100";
};

const EmptyRow = ({ message, colSpan }) => (
  <tr>
    <td colSpan={colSpan} className="px-5 py-10 text-center text-sm text-slate-500">
      {message}
    </td>
  </tr>
);

const IconButton = ({ title, children, className = "", ...props }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    className={`inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    {...props}
  >
    {children}
  </button>
);

const FilterSelect = ({ label, value, onChange, options, placeholder }) => (
  <label className="space-y-1">
    <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
    >
      <option value="">{placeholder}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  </label>
);

const FilterInput = ({ label, value, onChange, type = "text", placeholder }) => (
  <label className="space-y-1">
    <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
    <input
      type={type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
    />
  </label>
);

const ReportFilters = ({ filters, auditTypeOptions, sortOptions, searchPlaceholder, onFilterChange, onReset }) => (
  <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <div className="grid gap-3 md:grid-cols-[minmax(240px,1.4fr)_repeat(2,minmax(160px,1fr))] xl:grid-cols-[minmax(280px,1.4fr)_repeat(5,minmax(150px,1fr))_auto]">
      <label className="space-y-1">
        <span className="text-xs font-semibold uppercase text-slate-500">Search</span>
        <div className="flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-slate-500 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
          <Search size={17} />
          <input
            value={filters.search}
            onChange={(event) => onFilterChange("search", event.target.value)}
            className="w-full border-0 bg-transparent text-sm text-slate-700 outline-none"
            placeholder={searchPlaceholder}
          />
        </div>
      </label>
      <FilterSelect
        label="Audit type"
        value={filters.auditType}
        onChange={(value) => onFilterChange("auditType", value)}
        options={auditTypeOptions}
        placeholder="All types"
      />
      <FilterSelect
        label="Status"
        value={filters.status}
        onChange={(value) => onFilterChange("status", value)}
        options={statusOptions}
        placeholder="All statuses"
      />
      <FilterSelect
        label="Risk"
        value={filters.risk}
        onChange={(value) => onFilterChange("risk", value)}
        options={riskOptions}
        placeholder="All risk"
      />
      <FilterInput
        label="Department"
        value={filters.department}
        onChange={(value) => onFilterChange("department", value)}
        placeholder="Any department"
      />
      <FilterInput label="From" type="date" value={filters.dateFrom} onChange={(value) => onFilterChange("dateFrom", value)} />
      <FilterInput label="To" type="date" value={filters.dateTo} onChange={(value) => onFilterChange("dateTo", value)} />
      <div className="grid gap-3 md:grid-cols-2 xl:col-span-2">
        <FilterSelect
          label="Sort by"
          value={filters.sortBy}
          onChange={(value) => onFilterChange("sortBy", value)}
          options={sortOptions}
          placeholder="Created date"
        />
        <FilterSelect
          label="Order"
          value={filters.sortOrder}
          onChange={(value) => onFilterChange("sortOrder", value)}
          options={["desc", "asc"]}
          placeholder="Descending"
        />
      </div>
      <div className="flex items-end">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 xl:w-auto"
        >
          <X size={16} />
          Reset
        </button>
      </div>
    </div>
  </section>
);

const useReportFilters = () => {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [filters, setFilters] = useState({
    search: "",
    auditType: "",
    status: "",
    risk: "",
    department: "",
    dateFrom: "",
    dateTo: "",
    sortBy: "createdAt",
    sortOrder: "desc"
  });

  const queryParams = useMemo(
    () => ({
      page,
      limit,
      search: filters.search,
      auditType: filters.auditType,
      status: filters.status,
      risk: filters.risk,
      department: filters.department,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      sortBy: filters.sortBy || "createdAt",
      sortOrder: filters.sortOrder || "desc"
    }),
    [filters, limit, page]
  );

  const setFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const resetFilters = () => {
    setFilters({
      search: "",
      auditType: "",
      status: "",
      risk: "",
      department: "",
      dateFrom: "",
      dateTo: "",
      sortBy: "createdAt",
      sortOrder: "desc"
    });
    setPage(1);
  };

  const setPageSize = (nextLimit) => {
    setLimit(nextLimit);
    setPage(1);
  };

  return { filters, limit, page, queryParams, resetFilters, setFilter, setLimit: setPageSize, setPage };
};

const TableShell = ({ children }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="overflow-x-auto">{children}</div>
  </section>
);

const FinancialReportsTable = () => {
  const { showToast } = useToast();
  const [exportError, setExportError] = useState("");
  const [downloading, setDownloading] = useState("");
  const { filters, queryParams, resetFilters, setFilter, setLimit, setPage } = useReportFilters();
  const {
    data: auditResponse,
    isLoading,
    isFetching,
    error: queryError
  } = useGetFinancialAuditsQuery(queryParams);

  const audits = auditResponse?.data || auditResponse?.audits || [];
  const pagination = auditResponse?.pagination || null;
  const loading = isLoading || isFetching;
  const error = exportError || queryError?.data?.message || (queryError ? "Unable to load financial audits" : "");

  const exportReport = async (auditId, format) => {
    setDownloading(`${auditId}-${format}`);
    setExportError("");

    try {
      await downloadFile(
        `/financial-audits/${auditId}/report/${format}`,
        `${auditId}-financial-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
      showToast({ tone: "success", title: "Export ready", message: `${auditId} ${format.toUpperCase()} downloaded.` });
    } catch (apiError) {
      const message = apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`;
      setExportError(message);
      showToast({ tone: "error", title: "Export failed", message });
    } finally {
      setDownloading("");
    }
  };

  return (
    <div className="space-y-5 p-5 md:p-8">
      <ReportFilters
        filters={filters}
        auditTypeOptions={financialAuditTypes}
        sortOptions={["createdAt", "auditId", "auditType", "companyName", "employeeName", "department", "riskScore", "status"]}
        searchPlaceholder="Search audit ID, company, branch, person, department"
        onFilterChange={setFilter}
        onReset={resetFilters}
      />

      {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <TableShell>
        <table className="min-w-[1540px] divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {[
                "Audit ID",
                "Audit Type",
                "Date",
                "Company",
                "Branch",
                "Person Name",
                "Department",
                "Claimed Amount",
                "Verified Amount",
                "Objection Amount",
                "Recovery Amount",
                "Risk Score",
                "Status",
                "View Report",
                "Excel",
                "PDF"
              ].map((heading) => (
                <th key={heading} className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <EmptyRow colSpan={16} message="Loading financial audit reports..." />
            ) : audits.length === 0 ? (
              <EmptyRow colSpan={16} message="No financial audit reports match the selected filters." />
            ) : (
              audits.map((audit) => {
                const auditId = audit.auditId || audit._id;
                const objectionAmount = toNumber(audit.totalObjectionableAmount || audit.amountUnderObjection);
                const recoveryAmount = toNumber(audit.recoverySuggested || audit.totalRecoveryAmount || objectionAmount);

                return (
                  <tr key={auditId} className="align-top">
                    <td className="px-4 py-4 text-sm font-semibold text-brand-700">
                      <Link to={`/financial/reports/${auditId}`}>{auditId}</Link>
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.auditType)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{formatDate(audit.auditDate || audit.date || audit.createdAt)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-900">{textValue(audit.companyName)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.branch)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.employeeName, audit.personName)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.department)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{amountText(audit.totalClaimedAmount || audit.claimedAmount)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{amountText(audit.totalVerifiedAmount || audit.verifiedAmount)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{amountText(objectionAmount)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{amountText(recoveryAmount)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{riskScoreText(audit)}</td>
                    <td className="px-4 py-4">
                      <Badge>{audit.status || audit.finalStatus}</Badge>
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        to={`/financial/reports/${auditId}`}
                        title="View financial report"
                        aria-label={`View financial report ${auditId}`}
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye size={16} />
                        View
                      </Link>
                    </td>
                    <td className="px-4 py-4">
                      <IconButton
                        title="Download Excel report"
                        onClick={() => exportReport(auditId, "excel")}
                        disabled={downloading === `${auditId}-excel`}
                      >
                        <FileSpreadsheet size={17} />
                      </IconButton>
                    </td>
                    <td className="px-4 py-4">
                      <IconButton
                        title="Download PDF report"
                        onClick={() => exportReport(auditId, "pdf")}
                        disabled={downloading === `${auditId}-pdf`}
                      >
                        <FileText size={17} />
                      </IconButton>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableShell>

      <PaginationControls pagination={pagination} onPageChange={setPage} onLimitChange={setLimit} options={pageSizeOptions} />
    </div>
  );
};

const legalIssueText = (audit) =>
  textValue(
    audit.issue,
    audit.objection,
    audit.issueSummary,
    audit.objectionSummary,
    audit.remarks,
    audit.finalStatus === "Clean" ? "No objection recorded" : audit.finalStatus
  );

const LegalReportsTable = () => {
  const { showToast } = useToast();
  const [exportError, setExportError] = useState("");
  const [downloading, setDownloading] = useState("");
  const { filters, queryParams, resetFilters, setFilter, setLimit, setPage } = useReportFilters();
  const {
    data: auditResponse,
    isLoading,
    isFetching,
    error: queryError
  } = useGetLegalAuditsQuery(queryParams);

  const audits = auditResponse?.data || auditResponse?.audits || [];
  const pagination = auditResponse?.pagination || null;
  const loading = isLoading || isFetching;
  const error = exportError || queryError?.data?.message || (queryError ? "Unable to load legal audits" : "");

  const exportReport = async (auditId, format) => {
    setDownloading(`${auditId}-${format}`);
    setExportError("");

    try {
      await downloadFile(
        `/legal-audits/${auditId}/report/${format}`,
        `${auditId}-legal-report.${format === "pdf" ? "pdf" : "xlsx"}`
      );
      showToast({ tone: "success", title: "Export ready", message: `${auditId} ${format.toUpperCase()} downloaded.` });
    } catch (apiError) {
      const message = apiError.response?.data?.message || `Unable to export ${format.toUpperCase()} report`;
      setExportError(message);
      showToast({ tone: "error", title: "Export failed", message });
    } finally {
      setDownloading("");
    }
  };

  return (
    <div className="space-y-5 p-5 md:p-8">
      <ReportFilters
        filters={filters}
        auditTypeOptions={legalAuditTypes}
        sortOptions={["createdAt", "auditId", "legalAuditType", "companyName", "responsiblePerson", "department", "riskScore", "status"]}
        searchPlaceholder="Search audit ID, company, party, department, legal type"
        onFilterChange={setFilter}
        onReset={resetFilters}
      />

      {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <TableShell>
        <table className="min-w-[1400px] divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {[
                "Audit ID",
                "Legal Audit Type",
                "Date",
                "Company",
                "Branch",
                "Responsible Person / Party",
                "Department",
                "Issue / Objection",
                "Risk Score",
                "Penalty Exposure",
                "Status",
                "View Report",
                "Excel",
                "PDF"
              ].map((heading) => (
                <th key={heading} className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <EmptyRow colSpan={14} message="Loading legal audit reports..." />
            ) : audits.length === 0 ? (
              <EmptyRow colSpan={14} message="No legal audit reports match the selected filters." />
            ) : (
              audits.map((audit) => {
                const auditId = audit.auditId || audit._id;

                return (
                  <tr key={auditId} className="align-top">
                    <td className="px-4 py-4 text-sm font-semibold text-brand-700">
                      <Link to={`/legal/reports/${auditId}`}>{auditId}</Link>
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.legalAuditType, audit.auditType)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{formatDate(audit.auditDate || audit.date || audit.createdAt)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-900">{textValue(audit.companyName)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.branch)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.responsiblePerson, audit.partyName, audit.personName)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700">{textValue(audit.department)}</td>
                    <td className="max-w-sm px-4 py-4 text-sm leading-6 text-slate-700">{legalIssueText(audit)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">{riskScoreText(audit)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-slate-800">
                      {audit.penaltyExposure !== undefined || audit.penaltyAmount !== undefined
                        ? amountText(audit.penaltyExposure || audit.penaltyAmount)
                        : "Not available"}
                    </td>
                    <td className="px-4 py-4">
                      <Badge>{audit.status || audit.finalStatus}</Badge>
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        to={`/legal/reports/${auditId}`}
                        title="View legal report"
                        aria-label={`View legal report ${auditId}`}
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye size={16} />
                        View
                      </Link>
                    </td>
                    <td className="px-4 py-4">
                      <IconButton
                        title="Download Excel report"
                        onClick={() => exportReport(auditId, "excel")}
                        disabled={downloading === `${auditId}-excel`}
                      >
                        <FileSpreadsheet size={17} />
                      </IconButton>
                    </td>
                    <td className="px-4 py-4">
                      <IconButton
                        title="Download PDF report"
                        onClick={() => exportReport(auditId, "pdf")}
                        disabled={downloading === `${auditId}-pdf`}
                      >
                        <FileText size={17} />
                      </IconButton>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableShell>

      <PaginationControls pagination={pagination} onPageChange={setPage} onLimitChange={setLimit} options={pageSizeOptions} />
    </div>
  );
};

export const AuditListPage = ({ type }) => (
  <>
    <PageHeader
      title={`${type} Reports`}
      eyebrow={`${type} audit`}
      actions={
        <Link
          to={type === "Financial" ? "/financial/new" : "/legal/new"}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
        >
          <Plus size={18} />
          New {type.toLowerCase()} audit
        </Link>
      }
    />

    {type === "Financial" ? <FinancialReportsTable /> : <LegalReportsTable />}
  </>
);
