import { Policy } from "../models/Policy.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildSort,
  dateRangeFilter,
  escapeRegex,
  paginatedResponse,
  parsePaginationQuery
} from "../utils/pagination.js";

const mutableFields = ["policyName", "auditCategory", "ruleType", "conditions", "limits", "isActive"];

const pickPolicyFields = (body) =>
  mutableFields.reduce((payload, field) => {
    if (body[field] !== undefined) payload[field] = body[field];
    return payload;
  }, {});

export const createPolicy = asyncHandler(async (req, res) => {
  const { policyName, auditCategory, ruleType } = req.body;

  if (!policyName || !auditCategory || !ruleType) {
    throw new ApiError(400, "Policy name, audit category, and rule type are required");
  }

  const policy = await Policy.create({
    ...pickPolicyFields(req.body),
    createdBy: req.user._id
  });

  res.status(201).json({
    success: true,
    policy
  });
});

export const listPolicies = asyncHandler(async (req, res) => {
  const { auditCategory, ruleType, isActive, dateFrom, dateTo } = req.query;
  const search = req.query.search || req.query.q;
  const { page, limit, skip } = parsePaginationQuery(req.query);
  const filter = {};

  if (auditCategory) filter.auditCategory = auditCategory;
  if (ruleType) filter.ruleType = ruleType;
  if (isActive !== undefined) filter.isActive = isActive === "true";
  const createdAt = dateRangeFilter({ dateFrom, dateTo });
  if (createdAt) filter.createdAt = createdAt;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { policyName: pattern },
      { ruleType: pattern }
    ];
  }

  const sort = buildSort(
    req.query,
    ["createdAt", "updatedAt", "policyName", "auditCategory", "ruleType", "isActive"],
    "createdAt"
  );

  const [policies, total] = await Promise.all([
    Policy.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("createdBy", "name email role"),
    Policy.countDocuments(filter)
  ]);

  res.json(paginatedResponse({ data: policies, page, limit, total, aliases: { policies } }));
});

export const getPolicy = asyncHandler(async (req, res) => {
  const policy = await Policy.findById(req.params.id).populate("createdBy", "name email role");

  if (!policy) {
    throw new ApiError(404, "Policy not found");
  }

  res.json({
    success: true,
    policy
  });
});

export const updatePolicy = asyncHandler(async (req, res) => {
  const policy = await Policy.findByIdAndUpdate(req.params.id, pickPolicyFields(req.body), {
    new: true,
    runValidators: true
  }).populate("createdBy", "name email role");

  if (!policy) {
    throw new ApiError(404, "Policy not found");
  }

  res.json({
    success: true,
    policy
  });
});

export const deletePolicy = asyncHandler(async (req, res) => {
  const policy = await Policy.findByIdAndDelete(req.params.id);

  if (!policy) {
    throw new ApiError(404, "Policy not found");
  }

  res.json({
    success: true,
    message: "Policy deleted successfully"
  });
});
