import type { PaginationMetadata } from '../../../shared/dist/http/api-response.js';
import type { PaginationParams } from '../types/admin.ts';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Query parameters (?page=1&limit=20) ko safe positive integers aur Prisma `skip` offset me convert karta hai.
// Max limit 100 par cap isliye kiya hai taaki koi `?limit=999999` bhej kar DB overload na kare.
export function parsePagination(
  rawPage?: unknown,
  rawLimit?: unknown,
  defaultLimit = DEFAULT_LIMIT,
): PaginationParams {
  const parsedPage = Number(rawPage);
  const parsedLimit = Number(rawLimit);

  const page =
    Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : DEFAULT_PAGE;
  const limit =
    Number.isInteger(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_LIMIT)
      : defaultLimit;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

// `ApiResponse.paginated(...)` ke liye standardized pagination metadata object banata hai.
export function buildPaginationMeta(
  page: number,
  limit: number,
  totalItems: number,
): PaginationMetadata {
  const safeTotal = Math.max(0, totalItems);
  return {
    page,
    pageSize: limit,
    totalItems: safeTotal,
    totalPages: Math.max(1, Math.ceil(safeTotal / limit)),
  };
}

