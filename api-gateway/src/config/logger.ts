import { createServiceLogger } from '../../../shared/dist/logging/logger.js';
import { config } from './config.ts';

// Shared structured logger (pretty console format in dev, JSON in production / LOG_FORMAT=json).
const logger = createServiceLogger({
  serviceName: config.app.name,
  level: config.logging.level,
  environment: config.app.nodeEnv,
});

export default logger;

