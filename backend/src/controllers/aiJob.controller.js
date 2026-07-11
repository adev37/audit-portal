import { AiJob } from "../models/AiJob.js";
import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { normalizeAuditStatus, REVIEW_COMPLETE_STATUSES } from "../utils/auditStatus.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildPagination,
  dateRangeFilter,
  escapeRegex,
  parsePaginationQuery,
  slicePage
} from "../utils/pagination.js";

const hasManualExtractedData = (extractedData = {}) =>
  Object.values(extractedData || {}).some((value) => Array.isArray(value) && value.length > 0);

const groupByAuditId = (documents) =>
  documents.reduce((groups, document) => {
    const list = groups.get(document.auditId) || [];
    list.push(document);
    groups.set(document.auditId, list);
    return groups;
  }, new Map());

const latestDate = (values) =>
  values
    .filter(Boolean)
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => b - a)[0] || null;

const earliestDate = (values) =>
  values
    .filter(Boolean)
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => a - b)[0] || null;

const durationMs = (startedAt, completedAt) => {
  const started = startedAt ? new Date(startedAt) : null;
  const completed = completedAt ? new Date(completedAt) : null;
  if (!started || !completed || Number.isNaN(started.getTime()) || Number.isNaN(completed.getTime())) return null;
  return Math.max(completed - started, 0);
};

const latestJob = (jobs, agentName, predicate = () => true) =>
  jobs
    .filter((job) => job.agentName === agentName && predicate(job))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0] || null;

const jobHasText = (job, text) =>
  [job.error, ...(job.logs || []).map((log) => log.message)]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(text));

const averageConfidence = (values) => {
  const numbers = values.map(Number).filter((value) => Number.isFinite(value) && value > 0);
  if (!numbers.length) return null;
  return numbers.reduce((total, value) => total + value, 0) / numbers.length;
};

const firstNonEmpty = (values) => values.find((value) => value !== undefined && value !== null && value !== "") || "";

const normalizeStageKey = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

const buildStage = ({
  stage,
  status = "Pending",
  startedAt = null,
  completedAt = null,
  error = "",
  retryAvailable = false,
  provider = "",
  model = "",
  confidence = null,
  detail = "",
  job = null
}) => ({
  stage,
  stageKey: normalizeStageKey(stage),
  status,
  startedAt,
  completedAt,
  durationMs: durationMs(startedAt, completedAt),
  error,
  retryAvailable,
  provider,
  model,
  confidence,
  detail,
  jobId: job?.jobId || "",
  logs: job?.logs || []
});

const statusFromJob = (job, fallback = "Pending") => job?.status || fallback;

const buildAuditStages = ({ audit, category, documents, jobs, findings }) => {
  const normalizedStatus = normalizeAuditStatus(audit.status);
  const ocrJob = latestJob(jobs, "OCR Agent");
  const extractionJob = latestJob(jobs, "AI Extraction Agent");
  const ruleJob = latestJob(jobs, "Rule Check Agent");
  const reportJob = latestJob(jobs, "Report Agent");
  const pdfJob = latestJob(jobs, "Report Agent", (job) => jobHasText(job, "pdf"));
  const excelJob = latestJob(jobs, "Report Agent", (job) => jobHasText(job, "excel"));
  const ocrStartedAt = earliestDate([
    ocrJob?.startedAt,
    ...documents.map((document) => document.processedAt),
    ...documents.filter((document) => document.ocrStatus && document.ocrStatus !== "Pending").map((document) => document.updatedAt)
  ]);
  const ocrCompletedAt = latestDate([
    ocrJob?.completedAt,
    ...documents.filter((document) => ["Completed", "Low Quality", "Failed"].includes(document.ocrStatus)).map((document) => document.processedAt || document.updatedAt)
  ]);
  const extractionStartedAt = earliestDate([
    extractionJob?.startedAt,
    ...documents.filter((document) => document.extractionSource && document.extractionSource !== "None").map((document) => document.updatedAt)
  ]);
  const extractionCompletedAt = latestDate([
    extractionJob?.completedAt,
    ...documents.filter((document) => document.extractionSource && document.extractionSource !== "None").map((document) => document.updatedAt)
  ]);
  const documentsUploadedAt = latestDate(documents.map((document) => document.createdAt));
  const findingsGeneratedAt = latestDate(findings.map((finding) => finding.generatedAt || finding.createdAt));
  const hasRulesCompared = ["Rules Compared", "Report Generated"].includes(normalizedStatus) || ruleJob?.status === "Completed";
  const hasReportGenerated = normalizedStatus === "Report Generated" || Boolean(reportJob?.status === "Completed");
  const hasOcrComplete = documents.some((document) => ["Completed", "Low Quality"].includes(document.ocrStatus)) || ocrJob?.status === "Completed";
  const hasExtractionComplete = documents.some((document) => document.extractionSource && document.extractionSource !== "None") || extractionJob?.status === "Completed";
  const manualReviewCompleted =
    audit.reviewCompleted ||
    REVIEW_COMPLETE_STATUSES.includes(audit.status) ||
    hasManualExtractedData(audit.extractedData);
  const latestOcrDocument = [...documents]
    .filter((document) => document.ocrProvider || document.ocrConfidence)
    .sort((a, b) => new Date(b.processedAt || b.updatedAt || 0) - new Date(a.processedAt || a.updatedAt || 0))[0];
  const latestExtractionDocument = [...documents]
    .filter((document) => document.extractionSource && document.extractionSource !== "None")
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))[0];

  return [
    buildStage({
      stage: "Audit Created",
      status: "Completed",
      startedAt: audit.createdAt,
      completedAt: audit.createdAt,
      detail: "Audit record created."
    }),
    buildStage({
      stage: "Documents Uploaded",
      status: documents.length ? "Completed" : "Pending",
      startedAt: earliestDate(documents.map((document) => document.createdAt)),
      completedAt: documentsUploadedAt,
      detail: documents.length ? `${documents.length} document${documents.length === 1 ? "" : "s"} uploaded.` : "No documents uploaded."
    }),
    buildStage({
      stage: "OCR Started",
      status: ocrJob?.status === "Running" || documents.some((document) => document.ocrStatus === "Processing") ? "Running" : ocrStartedAt ? "Completed" : "Pending",
      startedAt: ocrStartedAt,
      completedAt: ocrStartedAt,
      error: ocrJob?.status === "Failed" ? ocrJob.error : "",
      retryAvailable: Boolean(ocrJob?.status === "Failed"),
      provider: latestOcrDocument?.ocrProvider || "",
      confidence: latestOcrDocument?.ocrConfidence || averageConfidence(documents.map((document) => document.ocrConfidence)),
      detail: ocrStartedAt ? "OCR processing was started." : "OCR has not started.",
      job: ocrJob
    }),
    buildStage({
      stage: "OCR Completed",
      status: ocrJob?.status === "Failed" ? "Failed" : hasOcrComplete ? "Completed" : ocrJob?.status === "Running" ? "Running" : "Pending",
      startedAt: ocrStartedAt,
      completedAt: hasOcrComplete || ocrJob?.status === "Failed" ? ocrCompletedAt : null,
      error: ocrJob?.status === "Failed" ? ocrJob.error : "",
      retryAvailable: Boolean(ocrJob?.status === "Failed"),
      provider: latestOcrDocument?.ocrProvider || "",
      confidence: latestOcrDocument?.ocrConfidence || averageConfidence(documents.map((document) => document.ocrConfidence)),
      detail: hasOcrComplete ? "OCR output stored on uploaded documents." : "OCR output not completed.",
      job: ocrJob
    }),
    buildStage({
      stage: "AI Extraction Started",
      status: extractionJob?.status === "Running" ? "Running" : extractionStartedAt ? "Completed" : "Pending",
      startedAt: extractionStartedAt,
      completedAt: extractionStartedAt,
      error: extractionJob?.status === "Failed" ? extractionJob.error : "",
      retryAvailable: Boolean(extractionJob?.status === "Failed"),
      provider: latestExtractionDocument?.extractionSource || "",
      model: latestExtractionDocument?.modelName || "",
      confidence: latestExtractionDocument?.extractionConfidence || averageConfidence(documents.map((document) => document.extractionConfidence)),
      detail: extractionStartedAt ? "AI extraction was started." : "AI extraction has not started.",
      job: extractionJob
    }),
    buildStage({
      stage: "AI Extraction Completed",
      status: extractionJob?.status === "Failed" ? "Failed" : hasExtractionComplete ? "Completed" : extractionJob?.status === "Running" ? "Running" : "Pending",
      startedAt: extractionStartedAt,
      completedAt: hasExtractionComplete || extractionJob?.status === "Failed" ? extractionCompletedAt : null,
      error: extractionJob?.status === "Failed" ? extractionJob.error : "",
      retryAvailable: Boolean(extractionJob?.status === "Failed"),
      provider: latestExtractionDocument?.extractionSource || "",
      model: latestExtractionDocument?.modelName || "",
      confidence: latestExtractionDocument?.extractionConfidence || averageConfidence(documents.map((document) => document.extractionConfidence)),
      detail: hasExtractionComplete ? "Structured data extracted into review workspace." : "AI extraction not completed.",
      job: extractionJob
    }),
    buildStage({
      stage: "Manual Review Completed",
      status: manualReviewCompleted ? "Completed" : "Pending",
      startedAt: audit.createdAt,
      completedAt: manualReviewCompleted ? audit.updatedAt : null,
      detail: manualReviewCompleted ? "Manual review workspace saved." : "Manual review pending."
    }),
    buildStage({
      stage: "Rules Compared",
      status: ruleJob?.status === "Failed" ? "Failed" : ruleJob?.status === "Running" ? "Running" : hasRulesCompared ? "Completed" : "Pending",
      startedAt: ruleJob?.startedAt,
      completedAt: hasRulesCompared || ruleJob?.status === "Failed" ? ruleJob?.completedAt || audit.updatedAt : null,
      error: ruleJob?.status === "Failed" ? ruleJob.error : "",
      retryAvailable: Boolean(ruleJob?.status === "Failed"),
      detail: hasRulesCompared ? "Rules compared against reviewed data." : "Rules have not been compared.",
      job: ruleJob
    }),
    buildStage({
      stage: "Findings Generated",
      status: findings.length ? "Completed" : ruleJob?.status === "Running" ? "Running" : ruleJob?.status === "Failed" ? "Failed" : "Pending",
      startedAt: ruleJob?.startedAt,
      completedAt: findingsGeneratedAt,
      error: ruleJob?.status === "Failed" ? ruleJob.error : "",
      retryAvailable: Boolean(ruleJob?.status === "Failed"),
      detail: `${findings.length} finding${findings.length === 1 ? "" : "s"} generated.`,
      job: ruleJob
    }),
    buildStage({
      stage: "Report Generated",
      status: reportJob?.status === "Failed" ? "Failed" : reportJob?.status === "Running" ? "Running" : hasReportGenerated ? "Completed" : "Pending",
      startedAt: reportJob?.startedAt,
      completedAt: hasReportGenerated || reportJob?.status === "Failed" ? reportJob?.completedAt || audit.updatedAt : null,
      error: reportJob?.status === "Failed" ? reportJob.error : "",
      retryAvailable: Boolean(reportJob?.status === "Failed"),
      detail: hasReportGenerated ? "Report generation/export activity completed." : "Report not generated.",
      job: reportJob
    }),
    buildStage({
      stage: "PDF Exported",
      status: statusFromJob(pdfJob),
      startedAt: pdfJob?.startedAt,
      completedAt: pdfJob?.completedAt,
      error: pdfJob?.error || "",
      retryAvailable: Boolean(pdfJob?.status === "Failed"),
      detail: pdfJob ? "PDF export job recorded." : "PDF has not been exported.",
      job: pdfJob
    }),
    buildStage({
      stage: "Excel Exported",
      status: statusFromJob(excelJob),
      startedAt: excelJob?.startedAt,
      completedAt: excelJob?.completedAt,
      error: excelJob?.error || "",
      retryAvailable: Boolean(excelJob?.status === "Failed"),
      detail: excelJob ? "Excel export job recorded." : "Excel has not been exported.",
      job: excelJob
    })
  ];
};

const buildAuditItem = (audit, category, documents, jobs, findings) => {
  const workflowJobs = jobs.filter((job) => job.auditCategory === category && job.auditId === audit.auditId);
  const stages = buildAuditStages({ audit, category, documents, jobs: workflowJobs, findings });

  return {
    auditId: audit.auditId,
    auditCategory: category,
    title: audit.companyName,
    subtitle:
      category === "Financial"
        ? `${audit.employeeName} / ${audit.department}`
        : `${audit.legalAuditType} / ${audit.department}`,
    status: normalizeAuditStatus(audit.status),
    finalStatus: audit.finalStatus,
    documentCount: documents.length,
    manualReviewCompleted:
      audit.reviewCompleted ||
      REVIEW_COMPLETE_STATUSES.includes(audit.status) ||
      hasManualExtractedData(audit.extractedData),
    updatedAt: audit.updatedAt,
    jobs: workflowJobs,
    stages
  };
};

export const listAiJobWorkflows = asyncHandler(async (req, res) => {
  const { page, limit } = parsePaginationQuery(req.query);
  const dateQuery = req.query.date ? { ...req.query, dateFrom: req.query.date, dateTo: req.query.date } : req.query;
  const [financialAudits, legalAudits, financialDocuments, legalDocuments, financialFindings, legalFindings] = await Promise.all([
    FinancialAudit.find({}).sort({ updatedAt: -1 }).lean(),
    LegalAudit.find({}).sort({ updatedAt: -1 }).lean(),
    FinancialDocument.find({}).sort({ createdAt: -1 }).lean(),
    LegalDocument.find({}).sort({ createdAt: -1 }).lean(),
    FinancialFinding.find({}).sort({ createdAt: -1 }).lean(),
    LegalFinding.find({}).sort({ createdAt: -1 }).lean()
  ]);

  const financialDocumentsByAudit = groupByAuditId(financialDocuments);
  const legalDocumentsByAudit = groupByAuditId(legalDocuments);
  const financialFindingsByAudit = groupByAuditId(financialFindings);
  const legalFindingsByAudit = groupByAuditId(legalFindings);

  const jobFilter = {};
  const createdAt = dateRangeFilter(dateQuery);
  if (createdAt) jobFilter.createdAt = createdAt;
  if (req.query.auditType) jobFilter.auditCategory = req.query.auditType;
  if (req.query.auditCategory) jobFilter.auditCategory = req.query.auditCategory;
  if (req.query.auditId) jobFilter.auditId = new RegExp(escapeRegex(req.query.auditId), "i");

  const jobs = await AiJob.find(jobFilter).sort({ createdAt: -1 }).lean();

  const search = req.query.search || req.query.q;
  const searchPattern = search ? new RegExp(escapeRegex(search), "i") : null;
  const workflowFilter = (workflow) => {
    const stageFilter = normalizeStageKey(req.query.stage || "");
    const statusFilter = String(req.query.status || "").toLowerCase();
    const dateRange = dateRangeFilter(dateQuery);
    const matchesStage =
      !stageFilter ||
      workflow.stages.some((stage) => stage.stageKey === stageFilter || normalizeStageKey(stage.stage).includes(stageFilter));
    const matchesStageStatus =
      !statusFilter || workflow.stages.some((stage) => String(stage.status || "").toLowerCase() === statusFilter);
    const matchesDate =
      !dateRange ||
      workflow.stages.some((stage) => {
        const values = [stage.startedAt, stage.completedAt].filter(Boolean).map((value) => new Date(value));
        return values.some((date) => {
          if (Number.isNaN(date.getTime())) return false;
          if (dateRange.$gte && date < dateRange.$gte) return false;
          if (dateRange.$lte && date > dateRange.$lte) return false;
          return true;
        });
      });
    const matchesSearch =
      !searchPattern ||
      [workflow.auditId, workflow.auditCategory, workflow.title, workflow.subtitle, workflow.status, workflow.finalStatus]
        .filter(Boolean)
        .some((value) => searchPattern.test(String(value)));
    const matchesAuditId = !req.query.auditId || new RegExp(escapeRegex(req.query.auditId), "i").test(workflow.auditId);
    const requestedCategory = req.query.auditType || req.query.auditCategory;
    const matchesCategory = !requestedCategory || workflow.auditCategory === requestedCategory;
    const matchesFinalStatus = !req.query.finalStatus || workflow.finalStatus === req.query.finalStatus;
    const matchesDepartment =
      !req.query.department || String(workflow.subtitle || "").toLowerCase().includes(String(req.query.department).toLowerCase());

    return matchesSearch && matchesAuditId && matchesCategory && matchesFinalStatus && matchesDepartment && matchesStage && matchesStageStatus && matchesDate;
  };

  const sortBy = ["auditId", "auditCategory", "status", "finalStatus", "updatedAt"].includes(req.query.sortBy)
    ? req.query.sortBy
    : "updatedAt";
  const sortDirection = String(req.query.sortOrder || "desc").toLowerCase() === "asc" ? 1 : -1;

  const workflows = [
    ...financialAudits.map((audit) =>
      buildAuditItem(
        audit,
        "Financial",
        financialDocumentsByAudit.get(audit.auditId) || [],
        jobs,
        financialFindingsByAudit.get(audit.auditId) || []
      )
    ),
    ...legalAudits.map((audit) =>
      buildAuditItem(
        audit,
        "Legal",
        legalDocumentsByAudit.get(audit.auditId) || [],
        jobs,
        legalFindingsByAudit.get(audit.auditId) || []
      )
    )
  ]
    .filter(workflowFilter)
    .sort((a, b) => {
      const left = a[sortBy] || "";
      const right = b[sortBy] || "";
      if (sortBy === "updatedAt") return (new Date(left || 0) - new Date(right || 0)) * sortDirection;
      return String(left).localeCompare(String(right)) * sortDirection;
    });

  const data = slicePage(workflows, { page, limit });

  res.json({
    success: true,
    data,
    workflows: data,
    pagination: buildPagination({ page, limit, total: workflows.length })
  });
});
