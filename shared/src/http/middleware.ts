import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ApiResponse } from './api-response.js';
import { AppError, NotFoundError } from './errors.js';

export interface HttpLogger {
  log(level: string, message: string, meta?: Record<string, unknown>): unknown;
  info(message: string, meta?: Record<string, unknown>): unknown;
  warn?(message: string, meta?: Record<string, unknown>): unknown;
  debug?(message: string, meta?: Record<string, unknown>): unknown;
  error(message: string, meta?: Record<string, unknown>): unknown;
}

interface NormalizedError {
  statusCode: number;
  code: string;
  message: string;
}

const statusCodes: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMIT_EXCEEDED',
  500: 'INTERNAL_SERVER_ERROR',
};

const statusMessages: Readonly<Record<number, string>> = {
  400: 'Bad request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  422: 'Request validation failed',
  429: 'Too many requests',
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readProperty(error: unknown, key: string): unknown {
  if (!isObject(error)) {
    return undefined;
  }

  try {
    return Reflect.get(error, key);
  } catch {
    return undefined;
  }
}

function isZodError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'ZodError';
}

function getStatusCode(error: unknown): number {
  if (error instanceof AppError) {
    return error.statusCode;
  }
  if (isZodError(error)) {
    return 422;
  }
  if (readProperty(error, 'code') === 'P2002') {
    return 409;
  }

  const status = readProperty(error, 'statusCode') ?? readProperty(error, 'status');
  return typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 400 &&
    status <= 599
    ? status
    : 500;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Internal server error';
}

function normalizeError(error: unknown, environment: string): NormalizedError {
  const statusCode = getStatusCode(error);

  if (error instanceof AppError) {
    return {
      statusCode,
      code: error.code,
      message:
        statusCode >= 500 && environment === 'production'
          ? 'Internal server error'
          : error.message,
    };
  }

  if (isZodError(error)) {
    return {
      statusCode,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
    };
  }

  if (readProperty(error, 'code') === 'P2002') {
    return {
      statusCode,
      code: 'CONFLICT',
      message: 'A record with the provided details already exists',
    };
  }

  if (readProperty(error, 'type') === 'entity.parse.failed') {
    return {
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: 'Malformed JSON request',
    };
  }

  const statusMessage = statusMessages[statusCode];
  const message =
    statusCode >= 500
      ? environment === 'production'
        ? 'Internal server error'
        : getErrorMessage(error)
      : statusMessage ?? 'Request failed';

  return {
    statusCode,
    code:
      statusCodes[statusCode] ??
      (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
    message,
  };
}

function redactSensitiveText(value: string): string {
  return value
    .replace(
      /(["']?(?:password|passphrase|otp|access[_ -]?token|refresh[_ -]?token|id[_ -]?token|authorization|cookie|secret|api[_ -]?key|client[_ -]?secret)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;}]+)/gi,
      '$1"[REDACTED]"',
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s/]+)(@)/gi, '$1[REDACTED]$3');
}

function safeString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  try {
    return String(value);
  } catch {
    return '[unprintable thrown value]';
  }
}

function getErrorDetails(error: unknown): Record<string, unknown> {
  try {
    if (isZodError(error)) {
      return {
        name: error.name,
        message: 'Request validation failed',
        stack: error.stack
          ? error.stack
              .split('\n')
              .filter((line) => /^\s+at\s/.test(line))
              .map(redactSensitiveText)
              .join('\n')
          : undefined,
      };
    }

    if (error instanceof Error) {
      const cause = error.cause;
      return {
        name: error.name,
        message: redactSensitiveText(error.message),
        stack: error.stack ? redactSensitiveText(error.stack) : undefined,
        cause:
          cause === undefined
            ? undefined
            : cause instanceof Error
              ? {
                  name: cause.name,
                  message: redactSensitiveText(cause.message),
                  stack: cause.stack ? redactSensitiveText(cause.stack) : undefined,
                }
              : redactSensitiveText(safeString(cause)),
      };
    }

    return {
      name: readProperty(error, 'name') ?? typeof error,
      message: redactSensitiveText(safeString(error)),
    };
  } catch {
    return {
      name: 'UnknownError',
      message: 'Unable to inspect thrown value',
    };
  }
}

function resolveRoutePath(req: Parameters<ErrorRequestHandler>[1]): string {
  const routePath = req.route?.path;
  if (typeof routePath === 'string') {
    return `${req.baseUrl ?? ''}${routePath}` || '/';
  }
  return req.path || '/';
}

function getRequestContext(req: Parameters<ErrorRequestHandler>[1]) {
  try {
    return {
      method: req.method,
      path: resolveRoutePath(req),
    };
  } catch {
    return { method: 'unknown', path: '/' };
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError('Route not found'));
};

function elapsedMs(startNs: bigint): number {
  return Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2));
}

// Logs request start (debug), completion with status-appropriate severity & hrtime duration, and client aborts.
export function createRequestLogger(logger: HttpLogger): RequestHandler {
  return (req, res, next) => {
    const startNs = process.hrtime.bigint();
    const requestPath = resolveRoutePath(req as Parameters<ErrorRequestHandler>[1]);
    const ip = req.ip;
    const userAgent = req.get('user-agent');
    let finished = false;

    logger.debug?.('Incoming request', {
      method: req.method,
      path: req.originalUrl || requestPath,
      ip,
      ...(userAgent ? { userAgent } : {}),
    });

    res.on('finish', () => {
      finished = true;
      const statusCode = res.statusCode;
      const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
      const contentLength = res.getHeader('content-length');

      logger.log(level, 'Request completed', {
        method: req.method,
        path: resolveRoutePath(req as Parameters<ErrorRequestHandler>[1]),
        statusCode,
        durationMs: elapsedMs(startNs),
        ...(ip ? { ip } : {}),
        ...(contentLength !== undefined ? { contentLength } : {}),
      });
    });

    res.on('close', () => {
      if (!finished) {
        logger.warn?.('Request aborted by client', {
          method: req.method,
          path: req.originalUrl || requestPath,
          durationMs: elapsedMs(startNs),
          ...(ip ? { ip } : {}),
        });
      }
    });

    next();
  };
}

export function createErrorHandler(
  environment: string,
  logger?: HttpLogger,
): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    try {
      const normalized = normalizeError(error, environment);
      const errorDetails = getErrorDetails(error);
      const errorName =
        typeof errorDetails.name === 'string' ? errorDetails.name : 'UnknownError';

      logger?.log(normalized.statusCode >= 500 ? 'error' : 'warn', 'Request failed', {
        ...getRequestContext(req),
        errorName,
        errorCode: normalized.code,
        statusCode: normalized.statusCode,
        error: errorDetails,
      });

      res
        .status(normalized.statusCode)
        .json(ApiResponse.fail(normalized.message, normalized.code));
    } catch (handlerError) {
      try {
        logger?.error('Error handler failed', {
          ...getRequestContext(req),
          error: getErrorDetails(handlerError),
        });
      } catch {
        process.stderr.write('Error handler failed while processing a request error\n');
      }

      if (res.headersSent) {
        next(handlerError);
        return;
      }

      res
        .status(500)
        .json(ApiResponse.fail('Internal server error', 'INTERNAL_SERVER_ERROR'));
    }
  };
}

