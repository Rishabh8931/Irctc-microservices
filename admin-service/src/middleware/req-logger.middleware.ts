import { createRequestLogger } from '../../../shared/dist/http/middleware.js';
import logger from '../config/logger.ts';

// Shared HTTP access logger: har request complete hone par method, path, statusCode, durationMs aur requestId log karta hai.
const reqLogger = createRequestLogger(logger);

export default reqLogger;
