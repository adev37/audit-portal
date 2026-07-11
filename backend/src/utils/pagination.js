const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

export const escapeRegex = (value) => String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const parsePaginationQuery = (query = {}) => {
  const page = Math.max(Number.parseInt(query.page, 10) || DEFAULT_PAGE, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

export const buildPagination = ({ page, limit, total }) => {
  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
};

export const paginatedResponse = ({ data, page, limit, total, aliases = {} }) => ({
  success: true,
  data,
  pagination: buildPagination({ page, limit, total }),
  ...aliases
});

export const dateRangeFilter = ({ dateFrom, dateTo }) => {
  if (!dateFrom && !dateTo) return undefined;

  const range = {};
  if (dateFrom) range.$gte = new Date(dateFrom);
  if (dateTo) {
    const endDate = new Date(dateTo);
    endDate.setHours(23, 59, 59, 999);
    range.$lte = endDate;
  }

  return range;
};

export const buildSort = ({ sortBy, sortOrder }, allowedFields, fallback = "createdAt") => {
  const field = allowedFields.includes(sortBy) ? sortBy : fallback;
  const direction = String(sortOrder || "desc").toLowerCase() === "asc" ? 1 : -1;
  return { [field]: direction };
};

export const slicePage = (items, { page, limit }) => {
  const start = (page - 1) * limit;
  return items.slice(start, start + limit);
};
