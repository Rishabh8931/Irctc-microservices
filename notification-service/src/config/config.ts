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

function readBoolean(name: string, defaultValue: boolean): boolean {
  const rawValue = readOptionalEnv(name);
  if (rawValue === undefined) {
    return defaultValue;
  }

  if (rawValue === 'true') {
    return true;
  }
  if (rawValue === 'false') {
    return false;
  }

  throw new Error(`${name} must be "true" or "false"`);
}

const port = readPositiveInteger('PORT', 4002);
if (port > 65_535) {
  throw new Error('PORT must be between 1 and 65535');
}

const logLevels = new Set(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']);
const configuredLogLevel = readOptionalEnv('LOG_LEVEL');
if (configuredLogLevel && !logLevels.has(configuredLogLevel)) {
  throw new Error(`LOG_LEVEL must be one of: ${[...logLevels].join(', ')}`);
}

const emailProvider = readOptionalEnv('EMAIL_PROVIDER') ?? 'resend';
if (emailProvider !== 'resend' && emailProvider !== 'smtp') {
  throw new Error('EMAIL_PROVIDER must be "resend" or "smtp"');
}

const kafkaBrokers = (readOptionalEnv('KAFKA_BROKER') ?? 'localhost:9092')
  .split(',')
  .map((broker) => broker.trim())
  .filter(Boolean);

if (kafkaBrokers.length === 0) {
  throw new Error('KAFKA_BROKER must contain at least one broker');
}

export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-notification-service',
    nodeEnv: readOptionalEnv('NODE_ENV') ?? 'development',
    port,
  }),
  logging: Object.freeze({
    level:
      configuredLogLevel ??
      (readOptionalEnv('NODE_ENV') === 'production' ? 'info' : 'debug'),
  }),
  kafka: Object.freeze({
    brokers: Object.freeze(kafkaBrokers),
    clientId: readOptionalEnv('KAFKA_CLIENT_ID') ?? 'irctc-notification-service',
    groupId: readOptionalEnv('KAFKA_GROUP_ID') ?? 'notification-service-group',
    retryBackoffMs: readPositiveInteger('KAFKA_RETRY_BACKOFF_MS', 1_000),
  }),
  email: Object.freeze({
    provider: emailProvider,
    resendApiKey: readOptionalEnv('RESEND_API_KEY'),
    resendFromAddress: readOptionalEnv('RESEND_FROM_EMAIL'),
    smtpHost: readOptionalEnv('SMTP_HOST'),
    smtpPort: readPositiveInteger('SMTP_PORT', 465),
    smtpSecure: readBoolean('SMTP_SECURE', true),
    smtpUser: readOptionalEnv('SMTP_USER'),
    smtpPassword: readOptionalEnv('SMTP_PASSWORD'),
    smtpFrom: readOptionalEnv('SMTP_FROM'),
  }),
});

