import { createRequestLogger } from '../../../shared/dist/http/middleware.js';
import logger from '../config/logger.ts';

const reqLogger = createRequestLogger(logger);

export default reqLogger;

