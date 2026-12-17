import { createLogger, format, transports } from 'winston';
import { getRequestId } from '../../../shared/dist/utils/requestContext.js';
import { config } from './config.ts';

const attachRequestId = format((info) => {
  const requestId = getRequestId();
  if (requestId) {
    info.requestId = requestId;
  }
  return info;
});

const logger = createLogger({
  level: config.logging.level,
  defaultMeta: { service: config.app.name },
  format: format.combine(
    attachRequestId(),
    format.timestamp(),
    format.errors({ stack: true }),
    format.json(),
  ),
  transports: [new transports.Console()],
});

export default logger;

