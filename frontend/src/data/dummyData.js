export const stats = [
  { label: "Total Reports", value: "42", change: "+12%", tone: "cyan" },
  { label: "Financial Audits", value: "18", change: "+5%", tone: "emerald" },
  { label: "Legal Audits", value: "14", change: "+8%", tone: "violet" },
  { label: "Flagged Items", value: "10", change: "-3%", tone: "rose" }
];

export const reports = [
  {
    id: "AR-2401",
    title: "Q1 Procurement Compliance Review",
    type: "Financial",
    department: "Procurement",
    status: "Review Completed",
    riskRating: "High",
    owner: "Nisha Verma",
    updatedAt: "Today"
  },
  {
    id: "AR-2402",
    title: "Contract Renewal Legal Audit",
    type: "Legal",
    department: "Legal",
    status: "Draft",
    riskRating: "Medium",
    owner: "Aarav Sharma",
    updatedAt: "Yesterday"
  },
  {
    id: "AR-2403",
    title: "Travel Expense Policy Audit",
    type: "Financial",
    department: "Finance",
    status: "Flagged",
    riskRating: "Critical",
    owner: "Nisha Verma",
    updatedAt: "2 days ago"
  },
  {
    id: "AR-2404",
    title: "Regulatory Filing Evidence Check",
    type: "Legal",
    department: "Compliance",
    status: "Report Generated",
    riskRating: "Low",
    owner: "Aarav Sharma",
    updatedAt: "Jun 28"
  }
];

export const objectionableData = [
  {
    id: "OBJ-1042",
    type: "Financial",
    severity: "Critical",
    source: "Travel Expenses",
    description: "Claim amount exceeds configured travel policy threshold.",
    owner: "Finance Operations",
    status: "Open"
  },
  {
    id: "OBJ-1088",
    type: "Financial",
    severity: "High",
    source: "Procurement",
    description: "Vendor invoice is missing three-way match evidence.",
    owner: "Procurement",
    status: "Review Completed"
  },
  {
    id: "OBJ-2110",
    type: "Legal",
    severity: "Medium",
    source: "Contracts",
    description: "Renewal clause evidence is not attached to the contract file.",
    owner: "Legal Operations",
    status: "Open"
  }
];

export const rulesDocuments = {
  financialRules: ["Delegation of Financial Powers", "Procurement Compliance Manual", "Travel and Reimbursement Policy"],
  legalRules: ["Contract Review Matrix", "Regulatory Filing Guidelines", "Litigation Hold Procedure"],
  policyFramework: ["Risk Classification Standard", "Evidence Retention Policy", "Audit Escalation Matrix"],
  documentTypes: ["Invoice", "Purchase Order", "Contract", "Policy Memo", "Board Resolution"]
};
