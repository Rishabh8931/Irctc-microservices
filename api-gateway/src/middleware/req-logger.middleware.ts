import { createRequestLogger } from '../../../shared/dist/http/middleware.js';
import logger from '../config/logger.ts';

// Shared HTTP access logger recording method, path, statusCode, durationMs, and requestId.
const reqLogger = createRequestLogger(logger);

export default reqLogger;

