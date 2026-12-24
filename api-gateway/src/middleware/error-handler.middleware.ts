import { createErrorHandler } from '../../../shared/dist/http/middleware.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// Shared centralized error middleware: normalizes AppError/HTTP status codes, redacts secrets, and logs failures.
const errorHandler = createErrorHandler(config.app.nodeEnv, logger);

export { createErrorHandler };
export default errorHandler;

