import { createLogger, format, transports, type Logger } from 'winston';
import { getRequestId } from '../messaging/request-context.js';

export interface ServiceLoggerOptions {
  serviceName: string;
  level: string;
}

const attachRequestId = format((info) => {
  const requestId = getRequestId();
  if (requestId) {
    info.requestId = requestId;
  }
  return info;
});

export function createServiceLogger({ serviceName, level }: ServiceLoggerOptions): Logger {
  return createLogger({
    level,
    defaultMeta: { service: serviceName },
    format: format.combine(
      attachRequestId(),
      format.timestamp(),
      format.errors({ stack: true }),
      format.json(),
    ),
    transports: [new transports.Console()],
  });
}

