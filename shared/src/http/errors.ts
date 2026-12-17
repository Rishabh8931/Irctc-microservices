export interface AppErrorOptions extends ErrorOptions {
  isOperational?: boolean;
}

const defaultCodes: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMIT_EXCEEDED',
  500: 'INTERNAL_SERVER_ERROR',
};

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number,
    code = defaultCodes[statusCode] ??
      (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
    options: AppErrorOptions = {},
  ) {
    super(message, options);

    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
      throw new RangeError('AppError statusCode must be an HTTP error status');
    }

    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = options.isOperational ?? true;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', code = 'BAD_REQUEST', options: AppErrorOptions = {}) {
    super(message, 400, code, options);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized', code = 'UNAUTHORIZED', options: AppErrorOptions = {}) {
    super(message, 401, code, options);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden', code = 'FORBIDDEN', options: AppErrorOptions = {}) {
    super(message, 403, code, options);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', code = 'NOT_FOUND', options: AppErrorOptions = {}) {
    super(message, 404, code, options);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', code = 'CONFLICT', options: AppErrorOptions = {}) {
    super(message, 409, code, options);
  }
}

export class ValidationError extends AppError {
  constructor(
    message = 'Request validation failed',
    code = 'VALIDATION_ERROR',
    options: AppErrorOptions = {},
  ) {
    super(message, 422, code, options);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = 'Too many requests',
    code = 'RATE_LIMIT_EXCEEDED',
    options: AppErrorOptions = {},
  ) {
    super(message, 429, code, options);
  }
}

export class InternalServerError extends AppError {
  constructor(
    message = 'Internal server error',
    code = 'INTERNAL_SERVER_ERROR',
    options: AppErrorOptions = {},
  ) {
    super(message, 500, code, { ...options, isOperational: options.isOperational ?? false });
  }
}

export { AppError as AppErrors };

