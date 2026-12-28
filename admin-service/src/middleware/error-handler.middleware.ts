import { createErrorHandler } from '../../../shared/dist/http/middleware.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// Shared centralized error middleware: AppError, Zod validation, aur Prisma errors ko clean ApiResponse JSON me badalta hai
// aur secrets redact karke structured logs likhta hai.
const errorHandler = createErrorHandler(config.app.nodeEnv, logger);

export default errorHandler;
