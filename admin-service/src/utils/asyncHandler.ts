// Shared HTTP utilities re-exported in one place so controllers/services avoid deep relative imports
// and zero helper code is duplicated across microservices.
export { asyncHandler, default } from '../../../shared/dist/http/async-handler.js';
export { ApiResponse } from '../../../shared/dist/http/api-response.js';
export type {
  ApiResponseOptions,
  PaginatedData,
  PaginationMetadata,
} from '../../../shared/dist/http/api-response.js';
export {
  AppError,
  AppErrors,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from './errors.ts';
export type { AppErrorOptions } from './errors.ts';
export {
  getRequestId,
  getUserContext,
  kafkaHeaders,
} from '../../../shared/dist/messaging/request-context.js';
export type { UserContext } from '../../../shared/dist/messaging/request-context.js';

import { getUserContext } from '../../../shared/dist/messaging/request-context.js';
import { UnauthorizedError } from './errors.ts';

// Helper jo shared AsyncLocalStorage context se authenticated admin/user ID nikalta hai.
// Agar gateway header missing ho toh seedha 401 UnauthorizedError throw karta hai.
export function getAuthenticatedUserId(): string {
  const userContext = getUserContext();
  if (!userContext?.userId) {
    throw new UnauthorizedError('Access token is required', 'ACCESS_TOKEN_REQUIRED');
  }
  return userContext.userId;
}

