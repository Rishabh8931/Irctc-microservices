// Shared HTTP error classes ko direct `shared/src/http/errors.ts` se import/re-export kar rahe hain
// taaki error handling consistent rahe aur custom error classes duplicate na hon.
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
} from '../../../shared/dist/http/errors.js';
export type { AppErrorOptions } from '../../../shared/dist/http/errors.js';

