export const auditStatusLabels = {
  "In Review": "Review Completed",
  Reviewed: "Rules Compared",
  Flagged: "Rules Compared"
};

export const normalizeAuditStatus = (status) => auditStatusLabels[status] || status || "Draft";

export const isReviewCompleteStatus = (status) =>
  ["Review Completed", "Rules Compared", "Report Generated"].includes(normalizeAuditStatus(status));

export const isRulesComparedStatus = (status) =>
  ["Rules Compared", "Report Generated"].includes(normalizeAuditStatus(status));

export const isInProgressStatus = (status) =>
  ["Draft", "Documents Uploaded", "Extracted", "Review Completed"].includes(normalizeAuditStatus(status));

export const isCompletedStatus = (status) =>
  ["Rules Compared", "Report Generated"].includes(normalizeAuditStatus(status));
