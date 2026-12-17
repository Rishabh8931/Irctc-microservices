import 'dotenv/config';
import {
  readBoolean,
  readCsvEnv,
  readLogLevel,
  readOptionalEnv,
  readPort,
  readPositiveInteger,
} from '../../../shared/dist/config/env.js';

// Read core runtime settings (environment name and HTTP health check port).
const nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development';
const port = readPort('PORT', 4002);

// Validate which email transport this service should use ('resend' or 'smtp').
const emailProvider = readOptionalEnv('EMAIL_PROVIDER') ?? 'resend';
if (emailProvider !== 'resend' && emailProvider !== 'smtp') {
  throw new Error('EMAIL_PROVIDER must be "resend" or "smtp"');
}

// Parse comma-separated Kafka broker addresses; fail fast if none are configured.
const kafkaBrokers = readCsvEnv('KAFKA_BROKER', 'localhost:9092');
if (kafkaBrokers.length === 0) {
  throw new Error('KAFKA_BROKER must contain at least one broker');
}

// Freeze the validated configuration so runtime code cannot mutate settings accidentally.
export const config = Object.freeze({
  app: Object.freeze({
    name: readOptionalEnv('SERVICE_NAME') ?? 'irctc-notification-service',
    nodeEnv,
    port,
  }),
  logging: Object.freeze({
    level: readLogLevel(nodeEnv),
  }),
  kafka: Object.freeze({
    brokers: kafkaBrokers,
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
