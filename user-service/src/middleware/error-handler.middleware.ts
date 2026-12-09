import type { ErrorRequestHandler } from 'express';
import { nodeEnv } from '../config/config.ts';
import logger from '../config/logger.ts';
import { ApiResponse } from '../utils/api-response.ts';
import { AppErrors } from '../utils/errors.ts';

function getStatusCode(error: unknown): number {
  if (typeof error !== 'object' || error === null) {
    return 500;
  }

  const status =
    'statusCode' in error ? error.statusCode : 'status' in error ? error.status : undefined;

  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? status
    : 500;
}

function getMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Internal server error';
}

function getErrorDetails(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }

  return { message: String(error) };
}

const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const statusCode = getStatusCode(error);
  const code =
    (error instanceof AppErrors && error.code) ||
    (statusCode >= 500
      ? 'INTERNAL_SERVER_ERROR'
      : statusCode === 404
        ? 'NOT_FOUND'
        : 'REQUEST_ERROR');
  const message =
    statusCode === 500 && nodeEnv === 'production'
      ? 'Internal server error'
      : getMessage(error);

  logger.log(statusCode >= 500 ? 'error' : 'warn', 'Request failed', {
    code,
    error: getErrorDetails(error),
    statusCode,
  });

  res.status(statusCode).json(ApiResponse.fail(message, code));
};

export default errorHandler;
