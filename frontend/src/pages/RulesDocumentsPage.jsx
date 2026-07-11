import { useEffect, useMemo, useState } from "react";
import { Edit3, FileStack, Loader2, Save, Trash2, Wand2, X } from "lucide-react";
import { Badge } from "../components/Badge";
import { ConfirmModal } from "../components/ConfirmModal";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { rulesDocuments } from "../data/dummyData";
import { api } from "../services/api";

const labels = {
  financialRules: "Financial Rules",
  legalRules: "Legal Rules",
  policyFramework: "Policy Framework",
  documentTypes: "Document Types"
};

const auditCategories = ["Financial", "Legal"];
const operators = [
  "Equals",
  "Not Equals",
  "Greater Than",
  "Less Than",
  "Contains",
  "Missing",
  "Duplicate",
  "Date Exceeded",
  "Invalid GSTIN",
  "Amount Mismatch",
  "Date Mismatch"
];
const actions = ["Flag", "Generate Objection", "Suggest Recovery", "Mark High Risk"];
const severities = ["Low", "Medium", "High", "Critical"];
const currencies = ["INR", "USD", "EUR", "GBP"];

const ruleTemplates = {
  Financial: [
    {
      label: "Hotel limit exceeded",
      policyName: "Hotel limit exceeded",
      auditType: "Expense Reimbursement",
      category: "Hotel",
      conditionField: "Hotel Amount",
      operator: "Greater Than",
      limitAmount: "5000",
      currency: "INR",
      severity: "High",
      action: "Generate Objection",
      recommendation: "Cap hotel reimbursement to the configured company limit."
    },
    {
      label: "Food limit exceeded",
      policyName: "Food limit exceeded",
      auditType: "Expense Reimbursement",
      category: "Food",
      conditionField: "Food Amount",
      operator: "Greater Than",
      limitAmount: "400",
      currency: "INR",
      severity: "Medium",
      action: "Suggest Recovery",
      recommendation: "Recover or cap food allowance above the daily company limit."
    },
    {
      label: "GST missing above limit",
      policyName: "GST missing above limit",
      auditType: "Tax Compliance",
      category: "Invoice",
      conditionField: "GSTIN",
      operator: "Missing",
      limitAmount: "5000",
      currency: "INR",
      severity: "High",
      action: "Generate Objection",
      recommendation: "Request a GST-compliant invoice for claims above the threshold."
    },
    {
      label: "Duplicate invoice",
      policyName: "Duplicate invoice",
      auditType: "Invoice Validation",
      category: "Invoice",
      conditionField: "Invoice Number",
      operator: "Duplicate",
      severity: "High",
      action: "Flag",
      recommendation: "Verify duplicate invoice history before reimbursement."
    },
    {
      label: "Missing receipt",
      policyName: "Missing receipt",
      auditType: "Document Check",
      category: "Receipt",
      conditionField: "Receipt",
      operator: "Missing",
      severity: "High",
      action: "Generate Objection",
      recommendation: "Request the receipt before processing the claim."
    },
    {
      label: "Amount mismatch",
      policyName: "Amount mismatch",
      auditType: "Reconciliation",
      category: "Invoice",
      conditionField: "Invoice Amount",
      operator: "Amount Mismatch",
      severity: "High",
      action: "Suggest Recovery",
      recommendation: "Compare claimed amount with invoice total and recover the difference."
    },
    {
      label: "Future invoice date",
      policyName: "Future invoice date",
      auditType: "Date Validation",
      category: "Invoice",
      conditionField: "Invoice Date",
      operator: "Date Exceeded",
      severity: "Medium",
      action: "Flag",
      recommendation: "Verify invoices dated after the audit period."
    },
    {
      label: "Old invoice date",
      policyName: "Old invoice date",
      auditType: "Date Validation",
      category: "Invoice",
      conditionField: "Invoice Date",
      operator: "Date Exceeded",
      value: "Audit period",
      severity: "Medium",
      action: "Flag",
      recommendation: "Check invoices older than the allowed claim period."
    }
  ],
  Legal: [
    {
      label: "Contract expired",
      policyName: "Contract expired",
      auditType: "Contract Review",
      category: "Contract",
      conditionField: "Contract Expiry Date",
      operator: "Date Exceeded",
      severity: "High",
      action: "Mark High Risk",
      recommendation: "Start renewal review or remediation for expired contracts."
    },
    {
      label: "License expired",
      policyName: "License expired",
      auditType: "License Review",
      category: "License",
      conditionField: "License Expiry Date",
      operator: "Date Exceeded",
      severity: "High",
      action: "Mark High Risk",
      recommendation: "Renew expired licenses and retain filing evidence."
    },
    {
      label: "Missing signature",
      policyName: "Missing signature",
      auditType: "Execution Check",
      category: "Contract",
      conditionField: "Signature",
      operator: "Missing",
      severity: "High",
      action: "Generate Objection",
      recommendation: "Obtain signed copy before relying on the agreement."
    },
    {
      label: "Missing stamp",
      policyName: "Missing stamp",
      auditType: "Execution Check",
      category: "Contract",
      conditionField: "Stamp",
      operator: "Missing",
      severity: "Medium",
      action: "Flag",
      recommendation: "Verify stamp requirement and obtain stamped copy where required."
    },
    {
      label: "Mandatory clause missing",
      policyName: "Mandatory clause missing",
      auditType: "Clause Review",
      category: "Clause Review",
      conditionField: "Mandatory Clause",
      operator: "Missing",
      severity: "Medium",
      action: "Generate Objection",
      recommendation: "Add or review the missing mandatory clause."
    },
    {
      label: "Renewal date missing",
      policyName: "Renewal date missing",
      auditType: "Renewal Review",
      category: "Contract",
      conditionField: "Renewal Date",
      operator: "Missing",
      severity: "Medium",
      action: "Flag",
      recommendation: "Capture renewal date for tracking and compliance follow-up."
    },
    {
      label: "Compliance due date missed",
      policyName: "Compliance due date missed",
      auditType: "Compliance Review",
      category: "Compliance",
      conditionField: "Compliance Due Date",
      operator: "Date Exceeded",
      severity: "Critical",
      action: "Mark High Risk",
      recommendation: "Escalate missed compliance due date and document remediation."
    },
    {
      label: "DPDP/privacy clause missing",
      policyName: "DPDP/privacy clause missing",
      auditType: "Privacy Review",
      category: "Clause Review",
      conditionField: "DPDP Privacy Clause",
      operator: "Missing",
      severity: "High",
      action: "Generate Objection",
      recommendation: "Add or review DPDP/privacy clause where personal data is handled."
    }
  ]
};

const operatorSymbols = {
  Equals: "=",
  "Not Equals": "!=",
  "Greater Than": ">",
  "Less Than": "<",
  Contains: "contains",
  Missing: "is missing",
  Duplicate: "is duplicate",
  "Date Exceeded": "date exceeded",
  "Invalid GSTIN": "has invalid GSTIN",
  "Amount Mismatch": "amount mismatch",
  "Date Mismatch": "date mismatch"
};

const createEmptyPolicyForm = (auditCategory) => ({
  policyName: "",
  auditCategory,
  auditType: "",
  category: "",
  conditionField: "",
  operator: "Greater Than",
  value: "",
  limitAmount: "",
  currency: "INR",
  severity: "Medium",
  action: "Generate Objection",
  recommendation: "",
  isActive: true,
  effectiveDate: "",
  expiryDate: "",
  conditions: "{}",
  limits: "{}",
  advancedMode: false
});

const safeStringify = (value) => JSON.stringify(value || {}, null, 2);

const parseJsonField = (value, label) => {
  try {
    return value.trim() ? JSON.parse(value) : {};
  } catch {
    throw new Error(`${label} must be valid JSON`);
  }
};

const toNumberOrBlank = (value) => {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  return Number.isFinite(number) ? number : "";
};

const formatDate = (value) => {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const formatRuleAmount = (amount, currency) => {
  if (amount === "" || amount === null || amount === undefined) return "";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    maximumFractionDigits: 0
  }).format(Number(amount || 0));
};

const inferLimitKey = (form) => {
  const text = `${form.policyName} ${form.auditType} ${form.category} ${form.conditionField}`.toLowerCase();
  if (text.includes("gst")) return "threshold";
  if (text.includes("mileage")) return "mileage";
  if (text.includes("expiry") || text.includes("expired") || text.includes("days")) return "days";
  return "amount";
};

const buildRuleJson = (form, existingConditions = {}, existingLimits = {}) => {
  const conditionValue = form.value || form.limitAmount || "";
  const limitNumber = toNumberOrBlank(form.limitAmount);
  const limitKey = inferLimitKey(form);

  const conditions = {
    ...existingConditions,
    auditType: form.auditType,
    category: form.category,
    description: form.recommendation,
    field: form.conditionField,
    operator: form.operator,
    value: conditionValue,
    severity: form.severity,
    action: form.action,
    recommendation: form.recommendation,
    effectiveDate: form.effectiveDate,
    expiryDate: form.expiryDate,
    ruleBuilder: {
      auditType: form.auditType,
      category: form.category,
      conditionField: form.conditionField,
      operator: form.operator,
      value: form.value,
      limitAmount: form.limitAmount,
      currency: form.currency,
      severity: form.severity,
      action: form.action,
      recommendation: form.recommendation,
      effectiveDate: form.effectiveDate,
      expiryDate: form.expiryDate
    }
  };

  const limits = {
    ...existingLimits,
    currency: form.currency,
    severity: form.severity,
    action: form.action,
    recommendation: form.recommendation,
    ruleBuilder: conditions.ruleBuilder
  };

  if (limitNumber !== "") {
    limits[limitKey] = limitNumber;
    if (limitKey !== "amount" && existingLimits.amount !== undefined) {
      limits.amount = existingLimits.amount;
    }
  }

  return {
    conditions,
    limits
  };
};

const getVisualFormFromPolicy = (policy) => {
  const conditions = policy.conditions || {};
  const limits = policy.limits || {};
  const builder = conditions.ruleBuilder || limits.ruleBuilder || {};
  const amount = builder.limitAmount ?? limits.amount ?? limits.threshold ?? limits.mileage ?? limits.days ?? "";

  return {
    policyName: policy.policyName,
    auditCategory: policy.auditCategory,
    auditType: builder.auditType || conditions.auditType || (builder.category || conditions.category ? policy.ruleType : "General"),
    category: builder.category || conditions.category || policy.ruleType || "",
    conditionField: builder.conditionField || conditions.field || conditions.dateField || conditions.uniqueField || "",
    operator: builder.operator || conditions.operator || (conditions.required ? "Missing" : "Greater Than"),
    value: builder.value || conditions.value || conditions.requiredValue || conditions.mode || "",
    limitAmount: amount === undefined ? "" : String(amount),
    currency: builder.currency || limits.currency || "INR",
    severity: builder.severity || conditions.severity || limits.severity || "Medium",
    action: builder.action || conditions.action || limits.action || "Generate Objection",
    recommendation: builder.recommendation || conditions.recommendation || limits.recommendation || "",
    isActive: policy.isActive,
    effectiveDate: builder.effectiveDate || conditions.effectiveDate || "",
    expiryDate: builder.expiryDate || conditions.expiryDate || "",
    conditions: safeStringify(conditions),
    limits: safeStringify(limits),
    advancedMode: false
  };
};

const getRuleMeta = (policy) => {
  const visual = getVisualFormFromPolicy(policy);
  return {
    auditType: visual.auditType || policy.ruleType || "General",
    category: visual.category || "Uncategorized",
    severity: visual.severity || "Medium",
    action: visual.action || "Generate Objection"
  };
};

const buildPreviewLine = (form) => {
  const left = form.conditionField || form.category || "Selected Field";
  const operator = operatorSymbols[form.operator] || form.operator;
  const right =
    ["Missing", "Duplicate", "Date Exceeded", "Invalid GSTIN", "Amount Mismatch", "Date Mismatch"].includes(form.operator)
      ? ""
      : form.value || formatRuleAmount(form.limitAmount, form.currency) || "Value";

  return `IF ${left} ${operator}${right ? ` ${right}` : ""}`;
};

const updateVisualForm = (form, updates) => {
  const nextForm = { ...form, ...updates };
  const currentConditions = parseJsonField(nextForm.conditions, "Conditions");
  const currentLimits = parseJsonField(nextForm.limits, "Limits");
  const { conditions, limits } = buildRuleJson(nextForm, currentConditions, currentLimits);

  return {
    ...nextForm,
    conditions: safeStringify(conditions),
    limits: safeStringify(limits)
  };
};

const Field = ({ label, children, span = "" }) => (
  <label className={`block ${span}`}>
    <span className="text-sm font-medium text-slate-700">{label}</span>
    {children}
  </label>
);

const inputClass =
  "mt-1 h-11 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

const textareaClass =
  "mt-1 min-h-24 w-full rounded-md border border-slate-300 px-3 py-3 text-sm text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

const applyTemplate = (form, template) =>
  updateVisualForm(form, {
    ...template,
    auditCategory: form.auditCategory,
    currency: template.currency || form.currency || "INR",
    isActive: form.isActive
  });

const RuleTemplates = ({ auditCategory, onApply }) => (
  <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
    <div className="mb-3 flex items-center gap-2">
      <Wand2 size={18} className="text-brand-700" />
      <div>
        <h3 className="text-sm font-semibold text-slate-950">Rule Templates</h3>
        <p className="text-xs text-slate-500">Start from common {auditCategory.toLowerCase()} controls.</p>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {(ruleTemplates[auditCategory] || []).map((template) => (
        <button
          key={template.label}
          type="button"
          onClick={() => onApply(template)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-800"
        >
          {template.label}
        </button>
      ))}
    </div>
  </section>
);

const RulePreview = ({ form }) => (
  <section className="rounded-lg border border-brand-200 bg-brand-50 p-4">
    <p className="text-xs font-semibold uppercase text-brand-700">Rule Preview</p>
    <p className="mt-2 text-base font-semibold text-slate-950">{buildPreviewLine(form)}</p>
    <p className="mt-1 text-sm font-semibold text-slate-800">THEN {form.action || "Generate Objection"}</p>
    <p className="mt-1 text-sm text-slate-600">Severity {form.severity || "Medium"}</p>
  </section>
);

const PolicyForm = ({ auditCategory, form, onChange, onSubmit, onCancel, saving, editing }) => {
  const setField = (field, value) => {
    try {
      onChange(updateVisualForm(form, { [field]: value }));
    } catch {
      onChange({ ...form, [field]: value });
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            {editing ? "Edit visual rule" : `Create ${auditCategory.toLowerCase()} rule`}
          </h2>
          <p className="text-sm text-slate-500">Visual rules are saved into compatible company rule JSON.</p>
        </div>
        {editing ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50"
            aria-label="Cancel editing"
          >
            <X size={17} />
          </button>
        ) : null}
      </div>

      <RuleTemplates auditCategory={form.auditCategory || auditCategory} onApply={(template) => onChange(applyTemplate(form, template))} />

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Rule Name" span="md:col-span-2">
          <input value={form.policyName} onChange={(event) => setField("policyName", event.target.value)} className={inputClass} required />
        </Field>
        <Field label="Audit Category">
          <select value={form.auditCategory} onChange={(event) => setField("auditCategory", event.target.value)} className={inputClass}>
            {auditCategories.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </Field>
        <Field label="Audit Type">
          <input value={form.auditType} onChange={(event) => setField("auditType", event.target.value)} className={inputClass} required />
        </Field>
        <Field label="Active/Inactive">
          <select value={form.isActive ? "true" : "false"} onChange={(event) => setField("isActive", event.target.value === "true")} className={inputClass}>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </Field>
        <Field label="Category">
          <input value={form.category} onChange={(event) => setField("category", event.target.value)} className={inputClass} required />
        </Field>
        <Field label="Condition Field">
          <input value={form.conditionField} onChange={(event) => setField("conditionField", event.target.value)} className={inputClass} />
        </Field>
        <Field label="Operator">
          <select value={form.operator} onChange={(event) => setField("operator", event.target.value)} className={inputClass}>
            {operators.map((operator) => (
              <option key={operator}>{operator}</option>
            ))}
          </select>
        </Field>
        <Field label="Value">
          <input value={form.value} onChange={(event) => setField("value", event.target.value)} className={inputClass} />
        </Field>
        <Field label="Limit Amount">
          <input type="number" value={form.limitAmount} onChange={(event) => setField("limitAmount", event.target.value)} className={inputClass} />
        </Field>
        <Field label="Currency">
          <select value={form.currency} onChange={(event) => setField("currency", event.target.value)} className={inputClass}>
            {currencies.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </Field>
        <Field label="Severity">
          <select value={form.severity} onChange={(event) => setField("severity", event.target.value)} className={inputClass}>
            {severities.map((severity) => (
              <option key={severity}>{severity}</option>
            ))}
          </select>
        </Field>
        <Field label="Action">
          <select value={form.action} onChange={(event) => setField("action", event.target.value)} className={inputClass}>
            {actions.map((action) => (
              <option key={action}>{action}</option>
            ))}
          </select>
        </Field>
        <Field label="Recommendation" span="md:col-span-2">
          <textarea value={form.recommendation} onChange={(event) => setField("recommendation", event.target.value)} className={textareaClass} />
        </Field>
        <Field label="Effective Date">
          <input type="date" value={form.effectiveDate} onChange={(event) => setField("effectiveDate", event.target.value)} className={inputClass} />
        </Field>
        <Field label="Expiry Date">
          <input type="date" value={form.expiryDate} onChange={(event) => setField("expiryDate", event.target.value)} className={inputClass} />
        </Field>
      </div>

      <RulePreview form={form} />

      <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <button
          type="button"
          onClick={() => onChange({ ...form, advancedMode: !form.advancedMode })}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          {form.advancedMode ? "Hide Advanced JSON Mode" : "Advanced JSON Mode"}
        </button>

        {form.advancedMode ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Field label="Conditions JSON">
              <textarea
                value={form.conditions}
                onChange={(event) => onChange({ ...form, conditions: event.target.value })}
                className="mt-1 min-h-44 w-full rounded-md border border-slate-300 px-3 py-3 font-mono text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </Field>
            <Field label="Limits JSON">
              <textarea
                value={form.limits}
                onChange={(event) => onChange({ ...form, limits: event.target.value })}
                className="mt-1 min-h-44 w-full rounded-md border border-slate-300 px-3 py-3 font-mono text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
              />
            </Field>
          </div>
        ) : null}
      </section>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:bg-slate-400"
      >
        {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
        {saving ? "Saving..." : editing ? "Update rule" : "Create rule"}
      </button>
    </form>
  );
};

const PolicyRulesPage = ({ auditCategory = "Financial" }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === "Admin";
  const [policies, setPolicies] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [form, setForm] = useState(() => updateVisualForm(createEmptyPolicyForm(auditCategory), {}));
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const loadPolicies = async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await api.get("/policies", { params: { auditCategory, page, limit } });
      setPolicies(data.data || data.policies || []);
      setPagination(data.pagination || null);
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Unable to load policies");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPolicies();
    setForm(updateVisualForm(createEmptyPolicyForm(auditCategory), {}));
    setEditingId(null);
  }, [auditCategory, page, limit]);

  const activeCount = useMemo(() => policies.filter((policy) => policy.isActive).length, [policies]);

  const resetForm = () => {
    setForm(updateVisualForm(createEmptyPolicyForm(auditCategory), {}));
    setEditingId(null);
  };

  const startEdit = (policy) => {
    setEditingId(policy._id);
    setForm(getVisualFormFromPolicy(policy));
    setMessage("");
    setError("");
  };

  const submitPolicy = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const currentConditions = parseJsonField(form.conditions, "Conditions");
      const currentLimits = parseJsonField(form.limits, "Limits");
      const { conditions, limits } = buildRuleJson(form, currentConditions, currentLimits);
      const payload = {
        policyName: form.policyName,
        auditCategory: form.auditCategory,
        ruleType: form.auditType || form.category || "General",
        conditions,
        limits,
        isActive: form.isActive
      };

      if (editingId) {
        await api.put(`/policies/${editingId}`, payload);
        setMessage(`${payload.auditCategory} rule updated successfully.`);
        showToast({ tone: "success", title: "Rule updated", message: `${payload.policyName} was saved.` });
      } else {
        await api.post("/policies", payload);
        setMessage(`${payload.auditCategory} rule created successfully.`);
        showToast({ tone: "success", title: "Rule created", message: `${payload.policyName} is ready for audit checks.` });
      }

      resetForm();
      await loadPolicies();
    } catch (apiError) {
      const message = apiError.response?.data?.message || apiError.message || "Unable to save policy";
      setError(message);
      showToast({ tone: "error", title: "Rule save failed", message });
    } finally {
      setSaving(false);
    }
  };

  const deletePolicy = async (policy) => {
    setError("");
    setMessage("");

    try {
      await api.delete(`/policies/${policy._id}`);
      setMessage(`${auditCategory} rule deleted successfully.`);
      showToast({ tone: "success", title: "Rule deleted", message: `${policy.policyName} was removed.` });
      await loadPolicies();
      if (editingId === policy._id) resetForm();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to delete policy";
      setError(message);
      showToast({ tone: "error", title: "Delete failed", message });
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete rule?"
        message={`This will remove ${deleteTarget?.policyName || "this rule"} from future audit checks.`}
        confirmLabel="Delete rule"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deletePolicy(deleteTarget)}
      />
      <PageHeader
        title={`${auditCategory} Visual Rule Builder`}
        eyebrow="Rules & Policies"
        actions={
          <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            {activeCount} active / {policies.length} total
          </div>
        }
      />
      <div className="grid min-w-0 gap-6 p-5 md:p-8 2xl:grid-cols-[560px_1fr]">
        {isAdmin ? (
          <PolicyForm
            auditCategory={auditCategory}
            form={form}
            onChange={setForm}
            onSubmit={submitPolicy}
            onCancel={resetForm}
            saving={saving}
            editing={Boolean(editingId)}
          />
        ) : (
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-950">View only</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {auditCategory} rules are managed by Admin users. Active rules are available here for audit review.
            </p>
          </section>
        )}

        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-950">Rule Library</h2>
            <p className="text-sm text-slate-500">
              Visual rule metadata is stored alongside compatible JSON for the existing rule engine.
            </p>
          </div>

          {error ? <div className="mx-5 mt-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div> : null}
          {message ? <div className="mx-5 mt-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</div> : null}

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {["Rule Name", "Audit Category", "Audit Type", "Category", "Severity", "Action", "Active", "Last Updated", "Actions"].map((heading) => (
                    <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="9" className="px-5 py-10 text-center text-sm text-slate-500">
                      Loading {auditCategory.toLowerCase()} rules...
                    </td>
                  </tr>
                ) : policies.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="px-5 py-10 text-center text-sm text-slate-500">
                      No {auditCategory.toLowerCase()} rules found.
                    </td>
                  </tr>
                ) : (
                  policies.map((policy) => {
                    const meta = getRuleMeta(policy);

                    return (
                      <tr key={policy._id}>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-950">{policy.policyName}</p>
                          <p className="text-sm text-slate-500">{policy.conditions?.description || policy.ruleType}</p>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-700">{policy.auditCategory}</td>
                        <td className="px-5 py-4 text-sm text-slate-700">{meta.auditType}</td>
                        <td className="px-5 py-4 text-sm text-slate-700">{meta.category}</td>
                        <td className="px-5 py-4">
                          <Badge>{meta.severity}</Badge>
                        </td>
                        <td className="px-5 py-4 text-sm font-semibold text-slate-700">{meta.action}</td>
                        <td className="px-5 py-4">
                          <Badge>{policy.isActive ? "Active" : "Inactive"}</Badge>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-500">{formatDate(policy.updatedAt || policy.createdAt)}</td>
                        <td className="px-5 py-4">
                          {isAdmin ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(policy)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50"
                                aria-label={`Edit ${policy.policyName}`}
                              >
                                <Edit3 size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(policy)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                                aria-label={`Delete ${policy.policyName}`}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          ) : (
                            <span className="text-sm text-slate-400">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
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

const StaticRulesDocumentsPage = ({ category }) => {
  const items = rulesDocuments[category] || [];
  const label = labels[category] || "Rules & Documents";

  return (
    <>
      <PageHeader title={label} eyebrow="Rules & Documents" />
      <div className="p-5 md:p-8">
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => (
            <article key={item} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                  <FileStack size={20} />
                </div>
                <span className="text-sm font-semibold text-slate-400">RD-{String(index + 1).padStart(3, "0")}</span>
              </div>
              <h2 className="text-lg font-semibold text-slate-950">{item}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Active reference material used by auditors during manual review and report preparation.
              </p>
            </article>
          ))}
        </section>
      </div>
    </>
  );
};

export const RulesDocumentsPage = ({ category }) => {
  if (category === "financialRules" || category === "policyFramework") {
    return <PolicyRulesPage auditCategory="Financial" />;
  }

  if (category === "legalRules") {
    return <PolicyRulesPage auditCategory="Legal" />;
  }

  return <StaticRulesDocumentsPage category={category} />;
};
