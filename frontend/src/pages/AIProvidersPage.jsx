import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Cpu,
  Edit3,
  FileCode2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X
} from "lucide-react";
import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";

const providerNameSuggestions = ["OpenAI", "OpenRouter", "Gemini", "Local", "Azure OCR", "Tesseract", "Claude"];
const providerKinds = ["openai", "openrouter", "gemini", "local", "generic"];
const providerTypes = ["LLM", "OCR", "Hybrid"];
const providerPurposes = ["OCR", "Extraction", "Audit Analysis", "Recommendation"];
const auditCategories = ["Financial", "Legal"];
const templateTypes = [
  "Document Classification",
  "Document Extraction",
  "Extraction Repair",
  "Financial Extraction",
  "Legal Extraction",
  "Financial Rule Explanation",
  "Legal Rule Explanation",
  "Report Recommendation"
];

const emptyProviderForm = {
  providerName: "OpenAI",
  providerKind: "openai",
  providerType: "LLM",
  baseUrl: "",
  apiKey: "",
  modelName: "",
  purpose: "Extraction",
  taskTypesText: "document_classification,document_extraction,vision_extraction,extraction_repair",
  taskModelsText: "{}",
  isActive: false,
  fallbackPriority: 1,
  timeout: 30000,
  maxRetries: 2,
  maxTokens: "",
  temperature: "",
  settingsText: "{}"
};

const emptyTemplateForm = {
  name: "",
  auditCategory: "Financial",
  templateType: "Financial Extraction",
  promptText: "",
  version: "1.0",
  isActive: true
};

const formatSettings = (settings) => JSON.stringify(settings || {}, null, 2);

const formatDate = (value) => {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
};

const parseSettings = (settingsText) => {
  try {
    const parsed = JSON.parse(settingsText || "{}");
    return { settings: parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}, error: "" };
  } catch {
    return { settings: null, error: "Settings must be valid JSON." };
  }
};

const TextInput = ({ label, ...props }) => (
  <label className="block">
    <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
    <input
      {...props}
      className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
    />
  </label>
);

const SelectInput = ({ label, children, ...props }) => (
  <label className="block">
    <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
    <select
      {...props}
      className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
    >
      {children}
    </select>
  </label>
);

const ToggleField = ({ checked, onChange, label }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
  >
    {checked ? <ToggleRight className="text-emerald-600" size={24} /> : <ToggleLeft className="text-slate-400" size={24} />}
    {label}
  </button>
);

const FormPanel = ({ title, icon: Icon, children, onCancel, saving, submitLabel }) => (
  <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-700">
          <Icon size={20} />
        </div>
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50"
        aria-label="Close form"
      >
        <X size={18} />
      </button>
    </div>
    <div className="space-y-4 p-5">{children}</div>
    <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <X size={17} />
        Cancel
      </button>
      <button
        type="submit"
        disabled={saving}
        className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900 disabled:bg-slate-400"
      >
        {saving ? <Loader2 className="animate-spin" size={17} /> : <Save size={17} />}
        {submitLabel}
      </button>
    </div>
  </section>
);

const ProviderForm = ({ form, setForm, editing, onSubmit, onCancel, saving }) => (
  <form onSubmit={onSubmit}>
    <FormPanel
      title={editing ? "Edit Provider" : "Add Provider"}
      icon={KeyRound}
      onCancel={onCancel}
      saving={saving}
      submitLabel={editing ? "Save provider" : "Add provider"}
    >
      <div className="grid gap-4 md:grid-cols-4">
        <TextInput
          label="Provider Name"
          value={form.providerName}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              providerName: event.target.value,
              providerKind: event.target.value.toLowerCase().includes("openrouter")
                ? "openrouter"
                : current.providerKind
            }))
          }
          list="provider-name-options"
          placeholder="OpenAI"
          required
        />
        <datalist id="provider-name-options">
          {providerNameSuggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <SelectInput
          label="Provider Kind"
          value={form.providerKind}
          onChange={(event) => setForm((current) => ({ ...current, providerKind: event.target.value }))}
        >
          {providerKinds.map((kind) => (
            <option key={kind} value={kind}>{kind}</option>
          ))}
        </SelectInput>
        <SelectInput
          label="Purpose"
          value={form.purpose}
          onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))}
        >
          {providerPurposes.map((purpose) => (
            <option key={purpose}>{purpose}</option>
          ))}
        </SelectInput>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TextInput
          label="Base URL"
          value={form.baseUrl}
          onChange={(event) => setForm((current) => ({ ...current, baseUrl: event.target.value }))}
          placeholder={form.providerKind === "openrouter" ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1"}
        />
        <SelectInput
          label="Provider Type"
          value={form.providerType}
          onChange={(event) => setForm((current) => ({ ...current, providerType: event.target.value }))}
        >
          {providerTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </SelectInput>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TextInput label="Extraction tasks" value={form.taskTypesText} onChange={(event) => setForm((current) => ({ ...current, taskTypesText: event.target.value }))} placeholder="document_classification,document_extraction,vision_extraction,extraction_repair" />
        <TextInput label="Task model overrides (JSON)" value={form.taskModelsText} onChange={(event) => setForm((current) => ({ ...current, taskModelsText: event.target.value }))} placeholder='{"document_extraction":"openai/gpt-4.1-mini"}' />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TextInput
          label="Model"
          value={form.modelName}
          onChange={(event) => setForm((current) => ({ ...current, modelName: event.target.value }))}
          placeholder={form.providerKind === "openrouter" ? "openai/gpt-4.1-mini" : "gpt-4.1-mini"}
          required
        />
        <TextInput
          label="Max Tokens"
          type="number"
          min="1"
          value={form.maxTokens}
          onChange={(event) => setForm((current) => ({ ...current, maxTokens: event.target.value }))}
          placeholder="Optional"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <TextInput
          label="Fallback Priority"
          type="number"
          min="1"
          value={form.fallbackPriority}
          onChange={(event) => setForm((current) => ({ ...current, fallbackPriority: event.target.value }))}
          required
        />
        <TextInput
          label="Timeout"
          type="number"
          min="1000"
          value={form.timeout}
          onChange={(event) => setForm((current) => ({ ...current, timeout: event.target.value }))}
          required
        />
        <TextInput
          label="Max Retries"
          type="number"
          min="0"
          max="10"
          value={form.maxRetries}
          onChange={(event) => setForm((current) => ({ ...current, maxRetries: event.target.value }))}
          required
        />
        <TextInput
          label="Temperature"
          type="number"
          min="0"
          max="2"
          step="0.1"
          value={form.temperature}
          onChange={(event) => setForm((current) => ({ ...current, temperature: event.target.value }))}
          placeholder="Optional"
        />
      </div>

      <TextInput
        label={editing ? "API Key Replacement" : "API Key"}
        type="password"
        value={form.apiKey}
        onChange={(event) => setForm((current) => ({ ...current, apiKey: event.target.value }))}
        placeholder={editing ? "Leave blank to keep stored key" : "Stored encrypted and shown masked"}
      />

      <label className="block">
        <span className="text-xs font-semibold uppercase text-slate-500">Advanced Settings JSON</span>
        <textarea
          value={form.settingsText}
          onChange={(event) => setForm((current) => ({ ...current, settingsText: event.target.value }))}
          rows={6}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
      </label>

      <ToggleField
        checked={form.isActive}
        onChange={(value) => setForm((current) => ({ ...current, isActive: value }))}
        label={form.isActive ? "Active" : "Inactive"}
      />
    </FormPanel>
  </form>
);

const PromptTemplateForm = ({ form, setForm, editing, onSubmit, onCancel, saving }) => (
  <form onSubmit={onSubmit}>
    <FormPanel
      title={editing ? "Edit Prompt Template" : "Add Prompt Template"}
      icon={FileCode2}
      onCancel={onCancel}
      saving={saving}
      submitLabel={editing ? "Save template" : "Add template"}
    >
      <div className="grid gap-4 md:grid-cols-4">
        <TextInput
          label="Name"
          value={form.name}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          placeholder="Financial extraction baseline"
          required
        />
        <SelectInput
          label="Audit Category"
          value={form.auditCategory}
          onChange={(event) => setForm((current) => ({ ...current, auditCategory: event.target.value }))}
        >
          {auditCategories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </SelectInput>
        <SelectInput
          label="Prompt Template"
          value={form.templateType}
          onChange={(event) => setForm((current) => ({ ...current, templateType: event.target.value }))}
        >
          {templateTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </SelectInput>
        <TextInput label="Version" value={form.version} onChange={(event) => setForm((current) => ({ ...current, version: event.target.value }))} placeholder="1.0" required />
      </div>
      <label className="block">
        <span className="text-xs font-semibold uppercase text-slate-500">Prompt Text</span>
        <textarea
          value={form.promptText}
          onChange={(event) => setForm((current) => ({ ...current, promptText: event.target.value }))}
          rows={9}
          required
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm leading-6 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
      </label>
      <ToggleField
        checked={form.isActive}
        onChange={(value) => setForm((current) => ({ ...current, isActive: value }))}
        label={form.isActive ? "Active" : "Inactive"}
      />
    </FormPanel>
  </form>
);

const ProviderMeta = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold uppercase text-slate-400">{label}</p>
    <p className="mt-1 break-words text-sm font-medium text-slate-700">{value || "Not available"}</p>
  </div>
);

export const AIProvidersPage = () => {
  const { showToast } = useToast();
  const [activeView, setActiveView] = useState("providers");
  const [providers, setProviders] = useState([]);
  const [promptTemplates, setPromptTemplates] = useState([]);
  const [providerForm, setProviderForm] = useState(emptyProviderForm);
  const [templateForm, setTemplateForm] = useState(emptyTemplateForm);
  const [editingProvider, setEditingProvider] = useState(null);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [showProviderForm, setShowProviderForm] = useState(false);
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const [testingProviderId, setTestingProviderId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadConfig = async () => {
    setLoading(true);
    setError("");

    try {
      const [providerResponse, templateResponse] = await Promise.all([
        api.get("/ai-config/providers"),
        api.get("/ai-config/prompt-templates")
      ]);
      setProviders(providerResponse.data.providers || []);
      setPromptTemplates(templateResponse.data.promptTemplates || []);
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to load AI configuration";
      setError(message);
      showToast({ tone: "error", title: "Configuration unavailable", message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const sortedProviders = useMemo(
    () => [...providers].sort((a, b) => (a.fallbackPriority || 100) - (b.fallbackPriority || 100)),
    [providers]
  );

  const providerStats = useMemo(
    () => ({
      configured: providers.length,
      active: providers.filter((provider) => provider.isActive).length,
      tested: providers.filter((provider) => provider.lastTestStatus === "Passed").length,
      templates: promptTemplates.length
    }),
    [providers, promptTemplates]
  );

  const openNewProvider = () => {
    setEditingProvider(null);
    setProviderForm({
      ...emptyProviderForm,
      fallbackPriority: providers.length + 1
    });
    setShowProviderForm(true);
    setMessage("");
    setError("");
  };

  const openEditProvider = (provider) => {
    setEditingProvider(provider);
    setProviderForm({
      providerName: provider.providerName || "",
      providerKind: provider.providerKind || "generic",
      providerType: provider.providerType || "LLM",
      baseUrl: provider.baseUrl || "",
      apiKey: "",
      modelName: provider.modelName || "",
      purpose: provider.purpose || "Extraction",
      taskTypesText: (provider.taskTypes || []).join(","),
      taskModelsText: formatSettings(provider.taskModels),
      isActive: Boolean(provider.isActive),
      fallbackPriority: provider.fallbackPriority || 1,
      timeout: provider.timeout || 30000,
      maxRetries: provider.maxRetries ?? 2,
      maxTokens: provider.maxTokens || "",
      temperature: provider.temperature ?? "",
      settingsText: formatSettings(provider.settings)
    });
    setShowProviderForm(true);
    setMessage("");
    setError("");
  };

  const openNewTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm(emptyTemplateForm);
    setShowTemplateForm(true);
    setMessage("");
    setError("");
  };

  const openEditTemplate = (template) => {
    setEditingTemplate(template);
    setTemplateForm({
      name: template.name || "",
      auditCategory: template.auditCategory || "Financial",
      templateType: template.templateType || "Financial Extraction",
      promptText: template.promptText || "",
      version: template.version || "1.0",
      isActive: Boolean(template.isActive)
    });
    setShowTemplateForm(true);
    setMessage("");
    setError("");
  };

  const saveProvider = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    const parsed = parseSettings(providerForm.settingsText);
    if (parsed.error) {
      setSaving(false);
      setError(parsed.error);
      return;
    }
    const parsedTaskModels = parseSettings(providerForm.taskModelsText);
    if (parsedTaskModels.error) { setSaving(false); setError("Task model overrides must be valid JSON."); return; }

    const payload = {
      providerName: providerForm.providerName.trim(),
      providerKind: providerForm.providerKind,
      providerType: providerForm.providerType,
      baseUrl: providerForm.baseUrl.trim(),
      modelName: providerForm.modelName.trim(),
      purpose: providerForm.purpose,
      taskTypes: providerForm.taskTypesText.split(",").map((value) => value.trim()).filter(Boolean),
      taskModels: parsedTaskModels.settings,
      isActive: providerForm.isActive,
      fallbackPriority: Number(providerForm.fallbackPriority || 1),
      timeout: Number(providerForm.timeout || 30000),
      maxRetries: Number(providerForm.maxRetries || 0),
      maxTokens: providerForm.maxTokens === "" ? null : Number(providerForm.maxTokens),
      temperature: providerForm.temperature === "" ? null : Number(providerForm.temperature),
      settings: parsed.settings
    };

    if (providerForm.apiKey) payload.apiKey = providerForm.apiKey;

    try {
      if (editingProvider) {
        await api.put(`/ai-config/providers/${editingProvider._id}`, payload);
      } else {
        await api.post("/ai-config/providers", payload);
      }
      setMessage("Provider settings saved.");
      showToast({ tone: "success", title: "Provider saved", message: `${payload.providerName} settings were stored securely.` });
      setShowProviderForm(false);
      await loadConfig();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to save provider settings";
      setError(message);
      showToast({ tone: "error", title: "Provider save failed", message });
    } finally {
      setSaving(false);
    }
  };

  const saveTemplate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      if (editingTemplate) {
        await api.put(`/ai-config/prompt-templates/${editingTemplate._id}`, templateForm);
      } else {
        await api.post("/ai-config/prompt-templates", templateForm);
      }
      setMessage("Prompt template saved.");
      showToast({ tone: "success", title: "Template saved", message: `${templateForm.name} is ready for future AI workflows.` });
      setShowTemplateForm(false);
      await loadConfig();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to save prompt template";
      setError(message);
      showToast({ tone: "error", title: "Template save failed", message });
    } finally {
      setSaving(false);
    }
  };

  const toggleProvider = async (provider) => {
    setError("");
    setMessage("");

    try {
      await api.patch(`/ai-config/providers/${provider._id}/active`, { isActive: !provider.isActive });
      setMessage(`${provider.providerName} ${provider.isActive ? "deactivated" : "activated"}.`);
      showToast({
        tone: "success",
        title: provider.isActive ? "Provider deactivated" : "Provider activated",
        message: provider.providerName
      });
      await loadConfig();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to update provider status";
      setError(message);
      showToast({ tone: "error", title: "Status update failed", message });
    }
  };

  const testProvider = async (provider) => {
    setTestingProviderId(provider._id);
    setError("");
    setMessage("");

    try {
      const response = await api.post(`/ai-config/providers/${provider._id}/test`);
      const test = response.data.test;
      const passed = test?.status === "Passed";
      setMessage(`${provider.providerName}: ${test?.message || "Connection test completed."}`);
      showToast({
        tone: passed ? "success" : "error",
        title: passed ? "Connection passed" : "Connection failed",
        message: test?.message || provider.providerName
      });
      await loadConfig();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to test provider connection";
      setError(message);
      showToast({ tone: "error", title: "Connection test failed", message });
    } finally {
      setTestingProviderId("");
    }
  };

  const deleteProvider = async (provider) => {
    if (!window.confirm(`Delete ${provider.providerName}?`)) return;

    setError("");
    setMessage("");

    try {
      await api.delete(`/ai-config/providers/${provider._id}`);
      setMessage(`${provider.providerName} deleted.`);
      showToast({ tone: "success", title: "Provider deleted", message: provider.providerName });
      await loadConfig();
    } catch (apiError) {
      const message = apiError.response?.data?.message || "Unable to delete provider";
      setError(message);
      showToast({ tone: "error", title: "Delete failed", message });
    }
  };

  return (
    <>
      <PageHeader
        title="AI Providers"
        eyebrow="Configuration"
        actions={
          <>
            <button
              type="button"
              onClick={loadConfig}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={18} />
              Refresh
            </button>
            <button
              type="button"
              onClick={activeView === "providers" ? openNewProvider : openNewTemplate}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-900"
            >
              <Plus size={18} />
              {activeView === "providers" ? "Add provider" : "Add template"}
            </button>
          </>
        }
      />

      <div className="space-y-6 p-5 md:p-8">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
        ) : null}
        {message ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {message}
          </div>
        ) : null}

        <section className="grid gap-4 md:grid-cols-4">
          {[
            ["Providers", providerStats.configured],
            ["Active", providerStats.active],
            ["Tests Passed", providerStats.tested],
            ["Templates", providerStats.templates]
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-700">
              <Bot size={20} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-950">Provider and Prompt Registry</h2>
              <p className="text-sm text-slate-500">Credentials are encrypted and only masked keys are shown.</p>
            </div>
          </div>
          <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-1">
            {[
              ["providers", "Providers"],
              ["templates", "Templates"]
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveView(key)}
                className={`h-9 rounded px-3 text-sm font-semibold ${
                  activeView === key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {activeView === "providers" && showProviderForm ? (
          <ProviderForm
            form={providerForm}
            setForm={setProviderForm}
            editing={editingProvider}
            onSubmit={saveProvider}
            onCancel={() => setShowProviderForm(false)}
            saving={saving}
          />
        ) : null}

        {activeView === "templates" && showTemplateForm ? (
          <PromptTemplateForm
            form={templateForm}
            setForm={setTemplateForm}
            editing={editingTemplate}
            onSubmit={saveTemplate}
            onCancel={() => setShowTemplateForm(false)}
            saving={saving}
          />
        ) : null}

        {loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading AI configuration...
          </div>
        ) : null}

        {activeView === "providers" && !loading ? (
          <section className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 md:flex-row md:items-center md:justify-between">
              <h2 className="text-lg font-semibold text-slate-950">Providers</h2>
              <p className="text-sm text-slate-500">Fallback runs from lowest priority number to highest.</p>
            </div>
            <div className="divide-y divide-slate-100">
              {sortedProviders.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-slate-500">No providers configured.</div>
              ) : (
                sortedProviders.map((provider, index) => {
                  const maskedKey = provider.maskedApiKey || provider.apiKey || "Not stored";
                  const keyStatus = provider.keyStatus || (provider.keyConfigured ? "configured" : "missing");
                  const recentLogs = (provider.usageLogs || []).slice(-3).reverse();

                  return (
                    <div key={provider._id} className="space-y-4 px-5 py-4">
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                            <Cpu size={20} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-slate-950">{provider.providerName}</p>
                              <Badge>{provider.isActive ? "Active" : "Inactive"}</Badge>
                              <Badge>{provider.lastTestStatus || "Not Tested"}</Badge>
                              <Badge>{keyStatus}</Badge>
                              <Badge>{provider.purpose || "Extraction"}</Badge>
                            </div>
                            <p className="mt-1 text-sm text-slate-600">
                              #{index + 1} fallback order · {provider.providerType || "LLM"} · {provider.modelName}
                            </p>
                            <p className="mt-1 text-sm text-slate-500">Kind: {provider.providerKind || "generic"}</p>
                            <p className="mt-1 break-all text-sm text-slate-500">Masked key: {maskedKey}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => testProvider(provider)}
                            disabled={testingProviderId === provider._id}
                            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:bg-slate-100"
                          >
                            {testingProviderId === provider._id ? <Loader2 className="animate-spin" size={18} /> : <Activity size={18} />}
                            Test
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProvider(provider)}
                            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {provider.isActive ? <ToggleLeft size={18} /> : <ToggleRight size={18} />}
                            {provider.isActive ? "Deactivate" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProvider(provider)}
                            className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-700 px-3 text-sm font-semibold text-white hover:bg-brand-900"
                          >
                            <Edit3 size={17} />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProvider(provider)}
                            className="inline-flex h-10 items-center gap-2 rounded-md border border-rose-200 bg-white px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 size={17} />
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-4 md:grid-cols-4">
                        <ProviderMeta label="Base URL" value={provider.baseUrl} />
                        <ProviderMeta label="Last Used" value={formatDate(provider.lastUsedAt)} />
                        <ProviderMeta label="Last Tested" value={formatDate(provider.lastTestedAt)} />
                        <ProviderMeta label="Timeout / Retries" value={`${provider.timeout || 30000} ms / ${provider.maxRetries ?? 0}`} />
                        <ProviderMeta label="Tokens / Temperature" value={`${provider.maxTokens || "Default"} / ${provider.temperature ?? "Default"}`} />
                      </div>

                      {provider.lastTestMessage ? (
                        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">{provider.lastTestMessage}</p>
                      ) : null}

                      {recentLogs.length ? (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase text-slate-400">Usage Logs</p>
                          {recentLogs.map((log, logIndex) => (
                            <div
                              key={`${provider._id}-${log.usedAt}-${logIndex}`}
                              className="flex flex-col gap-1 rounded-md border border-slate-200 px-3 py-2 text-sm md:flex-row md:items-center md:justify-between"
                            >
                              <span className="font-medium text-slate-700">
                                {log.event} · {log.status}
                              </span>
                              <span className="text-slate-500">
                                {formatDate(log.usedAt)} · {log.latencyMs || 0} ms
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        ) : null}

        {activeView === "templates" && !loading ? (
          <section className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-950">Prompt Templates</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {promptTemplates.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-slate-500">No prompt templates configured.</div>
              ) : (
                promptTemplates.map((template) => (
                  <div key={template._id} className="flex flex-col gap-4 px-5 py-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-slate-950">{template.name}</p>
                        <Badge>{template.auditCategory}</Badge>
                        <Badge>{template.templateType}</Badge>
                        <Badge>{template.isActive ? "Active" : "Inactive"}</Badge>
                      </div>
                      <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{template.promptText}</p>
                      <p className="mt-2 text-xs text-slate-400">Updated {formatDate(template.updatedAt)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditTemplate(template)}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-brand-700 px-3 text-sm font-semibold text-white hover:bg-brand-900"
                    >
                      <Edit3 size={17} />
                      Edit
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
};
