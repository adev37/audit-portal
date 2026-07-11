import { FinancialAudit } from "../models/FinancialAudit.js";
import { FinancialDocument } from "../models/FinancialDocument.js";
import { FinancialFinding } from "../models/FinancialFinding.js";
import { LegalAudit } from "../models/LegalAudit.js";
import { LegalDocument } from "../models/LegalDocument.js";
import { LegalFinding } from "../models/LegalFinding.js";
import { canonicalAuditPayloads } from "../utils/auditStatus.js";

const CACHE_TTL_MS = 45 * 1000;

const HIGH_RISK_FINAL_STATUSES = ["High Risk"];
const OBJECTION_FINAL_STATUSES = ["Objection Found", "High Risk"];
const CLEAN_FINAL_STATUSES = ["Clean"];
const REPORT_GENERATED_STATUSES = ["Report Generated"];
const PENDING_REVIEW_STATUSES = ["Documents Uploaded", "Extracted"];

let dashboardStatsCache = null;

const toNumber = (value) => Number(value || 0);

export const clearDashboardStatsCache = () => {
  dashboardStatsCache = null;
};

const aggregateAuditMetrics = async (Model, extraFinancialSums = false) => {
  const [result = {}] = await Model.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        reportsGenerated: {
          $sum: { $cond: [{ $in: ["$status", REPORT_GENERATED_STATUSES] }, 1, 0] }
        },
        cleanReports: {
          $sum: { $cond: [{ $in: ["$finalStatus", CLEAN_FINAL_STATUSES] }, 1, 0] }
        },
        objectionFound: {
          $sum: { $cond: [{ $in: ["$finalStatus", OBJECTION_FINAL_STATUSES] }, 1, 0] }
        },
        highRiskAudits: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $in: ["$finalStatus", HIGH_RISK_FINAL_STATUSES] },
                  { $gte: ["$riskScore", 70] }
                ]
              },
              1,
              0
            ]
          }
        },
        pendingManualReview: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$reviewCompleted", false] },
                  { $in: ["$status", PENDING_REVIEW_STATUSES] }
                ]
              },
              1,
              0
            ]
          }
        },
        totalClaimedAmount: { $sum: extraFinancialSums ? "$totalClaimedAmount" : 0 },
        totalVerifiedAmount: { $sum: extraFinancialSums ? "$totalVerifiedAmount" : 0 },
        totalObjectionAmount: { $sum: extraFinancialSums ? "$totalObjectionableAmount" : 0 }
      }
    }
  ]);

  return {
    total: result.total || 0,
    reportsGenerated: result.reportsGenerated || 0,
    cleanReports: result.cleanReports || 0,
    objectionFound: result.objectionFound || 0,
    highRiskAudits: result.highRiskAudits || 0,
    pendingManualReview: result.pendingManualReview || 0,
    totalClaimedAmount: result.totalClaimedAmount || 0,
    totalVerifiedAmount: result.totalVerifiedAmount || 0,
    totalObjectionAmount: result.totalObjectionAmount || 0
  };
};

const aggregateRecoverySuggested = async () => {
  const [financial = {}, legal = {}] = await Promise.all([
    FinancialFinding.aggregate([
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: [
                { $gt: ["$recoverySuggested", 0] },
                "$recoverySuggested",
                {
                  $cond: [
                    { $gt: ["$difference", 0] },
                    "$difference",
                    0
                  ]
                }
              ]
            }
          }
        }
      }
    ]),
    LegalFinding.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: "$recoverySuggested" }
        }
      }
    ])
  ]);

  return toNumber(financial[0]?.total) + toNumber(legal[0]?.total);
};

const aggregateOcrFailedDocuments = async () => {
  const [financialFailed, legalFailed] = await Promise.all([
    FinancialDocument.countDocuments({ ocrStatus: "Failed" }),
    LegalDocument.countDocuments({ ocrStatus: "Failed" })
  ]);

  return financialFailed + legalFailed;
};

const recentReports = async () => {
  const [financialReports, legalReports] = await Promise.all([
    FinancialAudit.find({ status: { $in: ["Rules Compared", "Report Generated"] } })
      .sort({ updatedAt: -1 })
      .limit(6)
      .populate("createdBy", "name role")
      .lean(),
    LegalAudit.find({ status: { $in: ["Rules Compared", "Report Generated"] } })
      .sort({ updatedAt: -1 })
      .limit(6)
      .populate("createdBy", "name role")
      .lean()
  ]);

  return {
    recentFinancialReports: canonicalAuditPayloads(financialReports),
    recentLegalReports: canonicalAuditPayloads(legalReports),
    recentReports: canonicalAuditPayloads([...financialReports, ...legalReports])
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .slice(0, 8)
  };
};

export const getDashboardStatsPayload = async () => {
  if (dashboardStatsCache && dashboardStatsCache.expiresAt > Date.now()) {
    return {
      ...dashboardStatsCache.payload,
      cache: {
        hit: true,
        ttlSeconds: Math.ceil((dashboardStatsCache.expiresAt - Date.now()) / 1000),
        generatedAt: dashboardStatsCache.payload.cache.generatedAt
      }
    };
  }

  const [
    financialMetrics,
    legalMetrics,
    totalRecoverySuggested,
    ocrFailedDocuments,
    recent
  ] = await Promise.all([
    aggregateAuditMetrics(FinancialAudit, true),
    aggregateAuditMetrics(LegalAudit, false),
    aggregateRecoverySuggested(),
    aggregateOcrFailedDocuments(),
    recentReports()
  ]);

  const cards = {
    totalFinancialAudits: financialMetrics.total,
    totalLegalAudits: legalMetrics.total,
    reportsGenerated: financialMetrics.reportsGenerated + legalMetrics.reportsGenerated,
    cleanReports: financialMetrics.cleanReports + legalMetrics.cleanReports,
    objectionFound: financialMetrics.objectionFound + legalMetrics.objectionFound,
    totalClaimedAmount: financialMetrics.totalClaimedAmount,
    totalVerifiedAmount: financialMetrics.totalVerifiedAmount,
    totalObjectionAmount: financialMetrics.totalObjectionAmount,
    totalRecoverySuggested: totalRecoverySuggested || financialMetrics.totalObjectionAmount,
    highRiskAudits: financialMetrics.highRiskAudits + legalMetrics.highRiskAudits,
    ocrFailedDocuments,
    pendingManualReview: financialMetrics.pendingManualReview + legalMetrics.pendingManualReview,
    totalFinancialReports: financialMetrics.total,
    totalLegalReports: legalMetrics.total,
    completedReports: financialMetrics.reportsGenerated + legalMetrics.reportsGenerated,
    totalObjectionableAmount: financialMetrics.totalObjectionAmount
  };

  const payload = {
    cards,
    recentReports: recent.recentReports,
    recentFinancialReports: recent.recentFinancialReports,
    recentLegalReports: recent.recentLegalReports,
    cache: {
      hit: false,
      ttlSeconds: Math.ceil(CACHE_TTL_MS / 1000),
      generatedAt: new Date().toISOString()
    }
  };

  dashboardStatsCache = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload
  };

  return payload;
};
