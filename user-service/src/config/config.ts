import 'dotenv/config';
import {
  readCsvEnv,
  readLogLevel,
  readOptionalEnv,
  readPort,
  readPositiveInteger,
} from '../../../shared/dist/config/env.js';

const nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development';
const port = readPort('PORT', 4001);
const corsOrigins = readCsvEnv('CORS_ORIGINS');
const kafkaBrokers = readCsvEnv('KAFKA_BROKER', 'localhost:9092');

if (kafkaBrokers.length === 0) {
  throw new Error('KAFKA_BROKER must contain at least one broker');
}

export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-user-service',
    nodeEnv,
    port,
    corsOrigins,
    requestBodyLimit: readOptionalEnv('REQUEST_BODY_LIMIT') ?? '1mb',
  }),
  logging: Object.freeze({
    level: readLogLevel(nodeEnv),
  }),
  database: Object.freeze({
    url: readOptionalEnv('DATABASE_URL'),
    directUrl: readOptionalEnv('DIRECT_URL'),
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
  kafka: Object.freeze({
    brokers: kafkaBrokers,
    clientId: readOptionalEnv('KAFKA_CLIENT_ID') ?? 'irctc-user-service',
  }),
  otp: Object.freeze({
    hmacSecret: readOptionalEnv('HMAC_SECRET'),
    rateLimitMaxRequests: readPositiveInteger('OTP_RATE_LIMIT_MAX_REQUESTS', 5),
    rateLimitWindowSeconds: readPositiveInteger('OTP_RATE_LIMIT_WINDOW_SECONDS', 60 * 60),
    ttlSeconds: readPositiveInteger('OTP_TTL_SECONDS', 5 * 60),
  }),
  authTokens: Object.freeze({
    redisUserTtl: readPositiveInteger('REDIS_USER_TTL', 86_400),
    accessTokenSecret: readOptionalEnv('ACCESS_TOKEN_SECRET'),
    refreshTokenSecret: readOptionalEnv('REFRESH_TOKEN_SECRET'),
    accessTokenTtlSeconds: readPositiveInteger('ACCESS_TOKEN_TTL_SECONDS', 15 * 60),
    refreshTokenTtlSeconds: readPositiveInteger('REFRESH_TOKEN_TTL_SECONDS', 7 * 24 * 60 * 60),
  }),
  google: Object.freeze({
    clientId: readOptionalEnv('GOOGLE_CLIENT_ID'),
  }),
});
