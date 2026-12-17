import { createServiceLogger } from '../../../shared/dist/logging/logger.js';
import { config } from './config.ts';

// Shared JSON logger that automatically attaches `service` and AsyncLocalStorage `requestId`.
const logger = createServiceLogger({
  serviceName: config.app.name,
  level: config.logging.level,
});

export default logger;
