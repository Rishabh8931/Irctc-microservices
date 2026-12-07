import { createLogger, format, transports } from 'winston';
import { nodeEnv } from './config.ts';

const logger = createLogger({
  level: process.env.LOG_LEVEL ?? (nodeEnv === 'production' ? 'info' : 'debug'),
  defaultMeta: { service: 'irctc-user-service' },
  format: format.combine(format.timestamp(), format.errors({ stack: true }), format.json()),
  transports: [new transports.Console()],
});

export default logger;
