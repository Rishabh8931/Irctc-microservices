import { createServiceLogger } from '../../../shared/dist/logging/logger.js';
import { config } from './config.ts';

// Shared structured logger banata hai: dev me readable console format aur production me JSON logs deta hai.
// AsyncLocalStorage ki wajah se har HTTP log me x-request-id automatically attach ho jata hai.
const logger = createServiceLogger({
  serviceName: config.app.name,
  level: config.logging.level,
  environment: config.app.nodeEnv,
});

export default logger;
