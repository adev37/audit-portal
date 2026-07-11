import { User } from "../models/User.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildSort,
  dateRangeFilter,
  escapeRegex,
  paginatedResponse,
  parsePaginationQuery
} from "../utils/pagination.js";

export const listUsers = asyncHandler(async (req, res) => {
  const { status, dateFrom, dateTo } = req.query;
  const search = req.query.search || req.query.q;
  const { page, limit, skip } = parsePaginationQuery(req.query);
  const filter = {};

  if (status) filter.status = status;
  if (req.query.role) filter.role = req.query.role;
  const createdAt = dateRangeFilter({ dateFrom, dateTo });
  if (createdAt) filter.createdAt = createdAt;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: pattern }, { email: pattern }, { role: pattern }, { status: pattern }];
  }

  const sort = buildSort(req.query, ["createdAt", "updatedAt", "name", "email", "role", "status"], "createdAt");

  const [users, total] = await Promise.all([
    User.find(filter).select("-password").sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);

  res.json(paginatedResponse({ data: users, page, limit, total, aliases: { users } }));
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role, status } = req.body;

  if (!name || !email || !password || !role) {
    throw new ApiError(400, "Name, email, password, and role are required");
  }

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError(409, "A user with this email already exists");
  }

  const user = await User.create({ name, email, password, role, status });

  res.status(201).json({
    success: true,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status
    }
  });
});
