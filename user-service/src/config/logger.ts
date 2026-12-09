import { createLogger, format, transports } from 'winston';
import { config } from './config.ts';

const logger = createLogger({
  level: config.logging.level,
  defaultMeta: { service: config.app.name },
  format: format.combine(format.timestamp(), format.errors({ stack: true }), format.json()),
  transports: [new transports.Console()],
});

export default logger;
