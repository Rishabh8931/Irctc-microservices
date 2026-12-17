# User Service

TypeScript Express microservice handling registration OTPs, email/password authentication, JWT cookie sessions, refresh-token rotation, Google OAuth sign-in/account linking, and Kafka notification event publishing for the IRCTC booking system.

## Shared Dependencies

Common cross-service modules are imported from `../shared` (built automatically by `build:shared`):
- Env helpers: `shared/config/env`
- HTTP errors, `ApiResponse`, `asyncHandler`, error/404/access-log middleware: `shared/http/*`
- Correlation ID middleware & Kafka header propagation: `shared/messaging/request-context`
- Kafka client factory & topic/event contracts: `shared/messaging/kafka`, `shared/constants/kafka-topics`, `shared/events/notification.events`
- Structured Winston logger (`service` + `requestId`): `shared/logging/logger`

## Requirements

- Node.js `>=20.19`
- PostgreSQL (Neon serverless via `@prisma/adapter-neon`)
- Redis
- Apache Kafka

## Run Locally

```sh
pnpm install
cp .env.example .env
pnpm run db:generate
pnpm run dev
```

## Configuration

Runtime settings are parsed and validated in [`src/config/config.ts`](./src/config/config.ts):
- **Server & HTTP**: `PORT` (default `4001`), `SERVICE_NAME`, `NODE_ENV`, `LOG_LEVEL`, `REQUEST_BODY_LIMIT`, `CORS_ORIGINS`
- **Database**: `DATABASE_URL` (Neon pooled URL for runtime queries) and `DIRECT_URL` (direct URL for Prisma CLI migrations); `src/config/prisma.ts` sets `transactionOptions` (`maxWait: 10_000`, `timeout: 10_000`) and warms up the pool on startup
- **Redis**: `REDIS_URL`, `REDIS_RECONNECT_BASE_DELAY_MS`, `REDIS_RECONNECT_MAX_DELAY_MS`, `REDIS_RECONNECT_JITTER_MS`
- **Kafka**: `KAFKA_BROKER` (comma-separated, default `localhost:9092`), `KAFKA_CLIENT_ID` (default `irctc-user-service`)
- **OTP & Rate Limiting**: `HMAC_SECRET` (>= 32 chars), `OTP_TTL_SECONDS`, `OTP_RATE_LIMIT_MAX_REQUESTS`, `OTP_RATE_LIMIT_WINDOW_SECONDS`, `API_RATE_LIMIT_WINDOW_MS`, `API_RATE_LIMIT_MAX_REQUESTS`
- **Auth & Google OAuth**: `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` (>= 32 chars each), `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_SECONDS`, `REDIS_USER_TTL`, `GOOGLE_CLIENT_ID`

See [docs/google-account-linking.md](./docs/google-account-linking.md) for Google account-linking policy and concurrency handling.

## Endpoints

- `GET /health` and `GET /api/v1/health` — service liveness checks
- `POST /api/v1/auth/send-otp` — hashes password, stores pending OTP session in Redis, publishes `notification.otp-email` to Kafka
- `POST /api/v1/auth/verify-otp` — verifies OTP, creates verified user in PostgreSQL, publishes `notification.welcome-email` to Kafka
- `POST /api/v1/auth/login` — verifies credentials and sets HTTP-only `access_token` & `refresh_token` cookies
- `POST /api/v1/auth/google` — verifies Google ID token, links/creates user inside an advisory-locked transaction, issues session cookies
- `GET /api/v1/auth/profile` — returns authenticated user profile
- `POST /api/v1/auth/rotate-refresh-token` — atomically rotates refresh token via Redis Lua script

## Scripts

- `pnpm run build:shared` — compile `../shared`
- `pnpm run dev` — build `shared`, generate Prisma Client, and run with `tsx watch`
- `pnpm run typecheck` — build `shared`, generate Prisma Client, and run `tsc --noEmit`
- `pnpm run build` — build `shared`, generate Prisma Client, and compile to `dist/`
- `pnpm test` — run `node:test` suite under `test/`
- `pnpm start` — run compiled `dist/server.js`
