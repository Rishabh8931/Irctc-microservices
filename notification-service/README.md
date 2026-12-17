# Notification Service

Kafka consumer microservice responsible for validating notification events, rendering HTML/text email templates, retrying transient delivery failures, routing poison/exhausted messages to a dead-letter queue (DLQ), and delivering emails via SMTP (Nodemailer) or Resend.

## Folder Structure

```text
notification-service/
├── .env.example
├── package.json
├── tsconfig.json
├── src/
│   ├── server.ts                         # Starts Kafka consumer, HTTP GET /health (:4002), graceful shutdown
│   ├── config/
│   │   ├── config.ts                     # Validated Kafka & email provider config (uses shared/config/env)
│   │   ├── kafka.ts                      # Kafka client, consumer group, DLQ producer, topic pre-creation
│   │   └── logger.ts                     # Winston JSON logger with x-request-id correlation
│   ├── kafka/
│   │   └── consumer/
│   │       └── notification.consumer.ts  # Subscribes to notification.* topics & restores AsyncLocalStorage requestId
│   ├── services/
│   │   ├── email.service.ts              # SMTP (Nodemailer) & Resend delivery
│   │   └── notification.handler.ts       # Zod validation, retries (DLQ_MAX_RETRIES = 3), and DLQ routing
│   └── templates/
│       └── email.templates.ts            # HTML-escaped OTP, welcome, booking, and payment email templates
└── test/
    └── notification-handler.test.ts      # Unit tests for all topics, retries, validation, and DLQ behavior
```

## Subscribed Kafka Topics

Defined in `../shared/src/constants/kafka-topics.ts`:
- `notification.otp-email` (`OtpEmailEvent`)
- `notification.welcome-email` (`WelcomeEmailEvent`)
- `notification.booking-email` (`BookingEmailEvent`)
- `notification.payment-email` (`PaymentEmailEvent`)
- **DLQ topic**: `dlq.notification-service` (`DlqEnvelope`)

### Retry & DLQ Policy
- Malformed JSON, empty payloads, invalid schemas, or unsupported topics are treated as non-retryable and routed immediately to `dlq.notification-service`.
- Transient email delivery failures are retried up to `DLQ_MAX_RETRIES` (`3`) attempts with linear backoff (`KAFKA_RETRY_BACKOFF_MS * attempt`) and Kafka heartbeats; if all attempts fail, the message and error metadata are published to `dlq.notification-service` preserving `x-request-id` headers.

## Run Locally

```sh
pnpm install
cp .env.example .env
pnpm run dev
```

## Configuration

- `PORT` (default `4002`), `SERVICE_NAME`, `NODE_ENV`, `LOG_LEVEL`
- `KAFKA_BROKER` (comma-separated, default `localhost:9092`), `KAFKA_CLIENT_ID`, `KAFKA_GROUP_ID`, `KAFKA_RETRY_BACKOFF_MS`
- `EMAIL_PROVIDER` (`resend` or `smtp`)
- Resend: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`

## Health Check & Scripts

- `GET /health` — returns `200` (`{ "status": "ok", "kafkaConnected": true }`) once the Kafka consumer is running, or `503` otherwise
- `pnpm run typecheck` — builds `shared` and runs `tsc --noEmit`
- `pnpm run build` — builds `shared` and compiles TypeScript to `dist/`
- `pnpm run dev` — builds `shared` and runs `tsx watch src/server.ts`
- `pnpm test` — runs unit tests in `test/*.test.ts`
- `pnpm start` — runs compiled `dist/server.js`

