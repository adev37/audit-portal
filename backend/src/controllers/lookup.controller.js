import { asyncHandler } from "../utils/asyncHandler.js";

export const getRulesAndDocuments = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      financialRules: [
        "Delegation of Financial Powers",
        "Procurement Compliance Manual",
        "Travel and Reimbursement Policy"
      ],
      legalRules: [
        "Contract Review Matrix",
        "Regulatory Filing Guidelines",
        "Litigation Hold Procedure"
      ],
      policyFramework: [
        "Risk Classification Standard",
        "Evidence Retention Policy",
        "Audit Escalation Matrix"
      ],
      documentTypes: ["Invoice", "Purchase Order", "Contract", "Policy Memo", "Board Resolution"]
    }
  });
});
