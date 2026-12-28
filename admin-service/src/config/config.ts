// .env file ke variables ko process.env me load karta hai sabse pehle
import 'dotenv/config';
// Shared package ke validated env helpers reuse kiye gaye hain taaki har service me env parsing duplicate na ho
import {
  readBoolean,
  readCsvEnv,
  readLogLevel,
  readOptionalEnv,
  readPort,
  readPositiveInteger,
} from '../../../shared/dist/config/env.js';

// App environment aur HTTP port read/validate kar rahe hain (admin-service gateway me port 4006 par mapped hai)
const nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development';
const port = readPort('PORT', 4006);
const corsOrigins = readCsvEnv('CORS_ORIGINS', 'http://localhost:3000');

// Kafka broker list parse kar rahe hain aur empty hone par startup par hi fail-fast error throw karte hain
const kafkaBrokers = readCsvEnv('KAFKA_BROKER', 'localhost:9092');

if (kafkaBrokers.length === 0) {
  throw new Error('KAFKA_BROKER must contain at least one broker');
}

// Object.freeze isliye use kiya hai taaki runtime par koi bhi module galti se config values mutate na kar sake
export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-admin-service',
    nodeEnv,
    port,
    corsOrigins,
    requestBodyLimit: readOptionalEnv('REQUEST_BODY_LIMIT') ?? '1mb',
    // api-gateway ke peeche chalne par X-Forwarded-* headers trust karne ke liye
    trustProxy: readBoolean('TRUST_PROXY', false),
  }),
  logging: Object.freeze({
    level: readLogLevel(nodeEnv),
  }),
  database: Object.freeze({
    // url: pooled runtime queries ke liye (Neon); directUrl: Prisma migrations ke liye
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
    // Service-level safety limit (default: 15 min me 100 requests per IP)
    windowMs: readPositiveInteger('API_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    maxRequests: readPositiveInteger('API_RATE_LIMIT_MAX_REQUESTS', 100),
  }),
  kafka: Object.freeze({
    brokers: kafkaBrokers,
    clientId: readOptionalEnv('KAFKA_CLIENT_ID') ?? 'irctc-admin-service',
  }),
});
