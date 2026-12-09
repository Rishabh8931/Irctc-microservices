import 'dotenv/config';

function readOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

function readPositiveInteger(name: string, defaultValue: number): number {
  const rawValue = readOptionalEnv(name);
  if (rawValue === undefined) {
    return defaultValue;
  }

  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return value;
}

const port = readPositiveInteger('PORT', 4001);
if (port > 65_535) {
  throw new Error('PORT must be between 1 and 65535');
}

const logLevels = new Set(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']);
const configuredLogLevel = readOptionalEnv('LOG_LEVEL');
if (configuredLogLevel && !logLevels.has(configuredLogLevel)) {
  throw new Error(`LOG_LEVEL must be one of: ${[...logLevels].join(', ')}`);
}

const corsOrigins = (readOptionalEnv('CORS_ORIGINS') ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-user-service',
    nodeEnv: readOptionalEnv('NODE_ENV') ?? 'development',
    port,
    corsOrigins: Object.freeze(corsOrigins),
    requestBodyLimit: readOptionalEnv('REQUEST_BODY_LIMIT') ?? '1mb',
  }),
  logging: Object.freeze({
    level: configuredLogLevel ??
      (readOptionalEnv('NODE_ENV') === 'production' ? 'info' : 'debug'),
  }),
  database: Object.freeze({
    url: readOptionalEnv('DATABASE_URL'),
    directUrl: readOptionalEnv('DIRECT_URL'),
  }),
  redis: Object.freeze({
    url: readOptionalEnv('REDIS_URL') ?? 'redis://localhost:6379',
    reconnectBaseDelayMs: readPositiveInteger('REDIS_RECONNECT_BASE_DELAY_MS', 100),
    reconnectMaxDelayMs: readPositiveInteger('REDIS_RECONNECT_MAX_DELAY_MS', 5_000),
    reconnectJitterMs: readPositiveInteger('REDIS_RECONNECT_JITTER_MS', 100),
  }),
  apiRateLimit: Object.freeze({
    windowMs: readPositiveInteger('API_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    maxRequests: readPositiveInteger('API_RATE_LIMIT_MAX_REQUESTS', 100),
  }),
  otp: Object.freeze({
    hmacSecret: readOptionalEnv('HMAC_SECRET'),
    rateLimitMaxRequests: readPositiveInteger('OTP_RATE_LIMIT_MAX_REQUESTS', 5),
    rateLimitWindowSeconds: readPositiveInteger('OTP_RATE_LIMIT_WINDOW_SECONDS', 60 * 60),
    ttlSeconds: readPositiveInteger('OTP_TTL_SECONDS', 5 * 60),
  }),
  email: Object.freeze({
    resendApiKey: readOptionalEnv('RESEND_API_KEY'),
    fromAddress: readOptionalEnv('RESEND_FROM_EMAIL'),
  }),

  

});
