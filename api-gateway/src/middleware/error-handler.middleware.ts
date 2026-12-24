import { createErrorHandler } from '../../../shared/dist/http/middleware.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

const errorHandler = createErrorHandler(config.app.nodeEnv, logger);

export { createErrorHandler };
export default errorHandler;

