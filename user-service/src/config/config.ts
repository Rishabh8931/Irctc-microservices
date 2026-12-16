import "dotenv/config";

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

function readBoolean(name: string, defaultValue: boolean): boolean {
  const rawValue = readOptionalEnv(name);
  if (rawValue === undefined) {
    return defaultValue;
  }

  if (rawValue === "true") {
    return true;
  }
  if (rawValue === "false") {
    return false;
  }

  throw new Error(`${name} must be "true" or "false"`);
}

const port = readPositiveInteger("PORT", 4001);
if (port > 65_535) {
  throw new Error("PORT must be between 1 and 65535");
}

const logLevels = new Set([
  "error",
  "warn",
  "info",
  "http",
  "verbose",
  "debug",
  "silly",
]);
const configuredLogLevel = readOptionalEnv("LOG_LEVEL");
if (configuredLogLevel && !logLevels.has(configuredLogLevel)) {
  throw new Error(`LOG_LEVEL must be one of: ${[...logLevels].join(", ")}`);
}

const corsOrigins = (readOptionalEnv("CORS_ORIGINS") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const emailProvider = readOptionalEnv("EMAIL_PROVIDER") ?? "resend";
if (emailProvider !== "resend" && emailProvider !== "smtp") {
  throw new Error('EMAIL_PROVIDER must be "resend" or "smtp"');
}

// Kafka
const kafkaBrokers = (readOptionalEnv("KAFKA_BROKER") ?? "localhost:9092")
  .split(",")
  .map((broker) => broker.trim())
  .filter(Boolean);

if (kafkaBrokers.length === 0) {
  throw new Error("KAFKA_BROKER must contain at least one broker");
}

export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv("SERVICE_NAME") ?? "irctc-user-service",
    nodeEnv: readOptionalEnv("NODE_ENV") ?? "development",
    port,
    corsOrigins: Object.freeze(corsOrigins),
    requestBodyLimit: readOptionalEnv("REQUEST_BODY_LIMIT") ?? "1mb",
  }),
  logging: Object.freeze({
    level:
      configuredLogLevel ??
      (readOptionalEnv("NODE_ENV") === "production" ? "info" : "debug"),
  }),
  database: Object.freeze({
    url: readOptionalEnv("DATABASE_URL"),
    directUrl: readOptionalEnv("DIRECT_URL"),
  }),
  redis: Object.freeze({
    url: readOptionalEnv("REDIS_URL") ?? "redis://localhost:6379",
    reconnectBaseDelayMs: readPositiveInteger(
      "REDIS_RECONNECT_BASE_DELAY_MS",
      100,
    ),
    reconnectMaxDelayMs: readPositiveInteger(
      "REDIS_RECONNECT_MAX_DELAY_MS",
      5_000,
    ),
    reconnectJitterMs: readPositiveInteger("REDIS_RECONNECT_JITTER_MS", 100),
  }),
  apiRateLimit: Object.freeze({
    windowMs: readPositiveInteger("API_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
    maxRequests: readPositiveInteger("API_RATE_LIMIT_MAX_REQUESTS", 100),
  }),

  // Kafka configuration
  kafka: Object.freeze({
    brokers: Object.freeze(kafkaBrokers),
    clientId: readOptionalEnv("KAFKA_CLIENT_ID") ?? "irctc-user-service",
  }),

  otp: Object.freeze({
    hmacSecret: readOptionalEnv("HMAC_SECRET"),
    rateLimitMaxRequests: readPositiveInteger("OTP_RATE_LIMIT_MAX_REQUESTS", 5),
    rateLimitWindowSeconds: readPositiveInteger(
      "OTP_RATE_LIMIT_WINDOW_SECONDS",
      60 * 60,
    ),
    ttlSeconds: readPositiveInteger("OTP_TTL_SECONDS", 5 * 60),
  }),
  authTokens: Object.freeze({
    redisUserTtl: readPositiveInteger("REDIS_USER_TTL", 86_400), // 1 day in seconds
    accessTokenSecret: readOptionalEnv("ACCESS_TOKEN_SECRET"),
    refreshTokenSecret: readOptionalEnv("REFRESH_TOKEN_SECRET"),
    accessTokenTtlSeconds: readPositiveInteger(
      "ACCESS_TOKEN_TTL_SECONDS",
      15 * 60,
    ),
    refreshTokenTtlSeconds: readPositiveInteger(
      "REFRESH_TOKEN_TTL_SECONDS",
      7 * 24 * 60 * 60,
    ),
  }),
  google: Object.freeze({
    clientId: readOptionalEnv("GOOGLE_CLIENT_ID"),
  }),
  email: Object.freeze({
    provider: emailProvider,
    resendApiKey: readOptionalEnv("RESEND_API_KEY"),
    resendFromAddress: readOptionalEnv("RESEND_FROM_EMAIL"),
    smtpHost: readOptionalEnv("SMTP_HOST"),
    smtpPort: readPositiveInteger("SMTP_PORT", 465),
    smtpSecure: readBoolean("SMTP_SECURE", true),
    smtpUser: readOptionalEnv("SMTP_USER"),
    smtpPassword: readOptionalEnv("SMTP_PASSWORD"),
    smtpFrom: readOptionalEnv("SMTP_FROM"),
  }),
});
