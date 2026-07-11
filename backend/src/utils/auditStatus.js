export const AUDIT_STATUSES = [
  "Draft",
  "Documents Uploaded",
  "Extracted",
  "Review Completed",
  "Rules Compared",
  "Report Generated"
];

export const LEGACY_AUDIT_STATUS_MAP = {
  "In Review": "Review Completed",
  Reviewed: "Rules Compared",
  Flagged: "Rules Compared"
};

const REVERSE_LEGACY_STATUS_MAP = AUDIT_STATUSES.reduce((groups, status) => {
  groups[status] = [status];
  return groups;
}, {});

Object.entries(LEGACY_AUDIT_STATUS_MAP).forEach(([legacyStatus, canonicalStatus]) => {
  REVERSE_LEGACY_STATUS_MAP[canonicalStatus] = [
    ...(REVERSE_LEGACY_STATUS_MAP[canonicalStatus] || [canonicalStatus]),
    legacyStatus
  ];
});

export const AUDIT_STATUS_VALUES = [
  ...AUDIT_STATUSES,
  ...Object.keys(LEGACY_AUDIT_STATUS_MAP)
];

export const normalizeAuditStatus = (status) => LEGACY_AUDIT_STATUS_MAP[status] || status || "Draft";

export const auditStatusQueryValues = (status) =>
  REVERSE_LEGACY_STATUS_MAP[normalizeAuditStatus(status)] || [normalizeAuditStatus(status)];

export const canonicalAuditPayload = (audit) => {
  if (!audit) return audit;
  const payload = typeof audit.toObject === "function" ? audit.toObject() : { ...audit };
  payload.status = normalizeAuditStatus(payload.status);
  return payload;
};

export const canonicalAuditPayloads = (audits = []) => audits.map(canonicalAuditPayload);

export const REVIEW_COMPLETE_STATUSES = [
  "Review Completed",
  "Rules Compared",
  "Report Generated",
  "Reviewed"
];

export const RULES_COMPARED_STATUSES = ["Rules Compared", "Report Generated", "Reviewed"];
