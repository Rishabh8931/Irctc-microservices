import 'dotenv/config';
import {
  readBoolean,
  readCsvEnv,
  readLogLevel,
  readOptionalEnv,
  readPort,
  readPositiveInteger,
  readUrl,
} from '../../../shared/dist/config/env.js';

const nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development';
const port = readPort('PORT', 4000);
const corsOrigins = readCsvEnv('CORS_ORIGINS', 'http://localhost:3000');

export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-api-gateway',
    nodeEnv,
    port,
    corsOrigins,
    requestBodyLimit: readOptionalEnv('REQUEST_BODY_LIMIT') ?? '1mb',
    trustProxy: readBoolean('TRUST_PROXY', false),
  }),
  logging: Object.freeze({
    level: readLogLevel(nodeEnv),
  }),
  redis: Object.freeze({
    url: readOptionalEnv('REDIS_URL') ?? 'redis://localhost:6380',
    reconnectBaseDelayMs: readPositiveInteger('REDIS_RECONNECT_BASE_DELAY_MS', 100),
    reconnectMaxDelayMs: readPositiveInteger('REDIS_RECONNECT_MAX_DELAY_MS', 5_000),
    reconnectJitterMs: readPositiveInteger('REDIS_RECONNECT_JITTER_MS', 100),
  }),
  apiRateLimit: Object.freeze({
    windowMs: readPositiveInteger('API_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    maxRequests: readPositiveInteger('API_RATE_LIMIT_MAX_REQUESTS', 100),
  }),
  proxy: Object.freeze({
    timeoutMs: readPositiveInteger('PROXY_TIMEOUT_MS', 10_000),
  }),
  auth: Object.freeze({
    accessTokenSecret: readOptionalEnv('ACCESS_TOKEN_SECRET'),
  }),
  services: Object.freeze({
    user: readUrl('USER_SERVICE_URL', 'http://localhost:4001'),
    notification: readUrl('NOTIFICATION_SERVICE_URL', 'http://localhost:4002'),
    search: readUrl('SEARCH_SERVICE_URL', 'http://localhost:4003'),
    inventory: readUrl('INVENTORY_SERVICE_URL', 'http://localhost:4004'),
    booking: readUrl('BOOKING_SERVICE_URL', 'http://localhost:4005'),
    admin: readUrl('ADMIN_SERVICE_URL', 'http://localhost:4006'),
  }),
});

