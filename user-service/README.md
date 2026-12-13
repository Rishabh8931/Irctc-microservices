# User Service

TypeScript Express API scaffold for the IRCTC ticket-booking system. Business
logic and persistence are intentionally not included.

## Requirements

- Node.js 20.19 or newer
- npm
- TypeScript (installed through the project dependencies)

## Run locally

```sh
npm install
cp .env.example .env
docker compose up -d redis
npm run dev
```

Start RedisInsight with `docker compose up -d redis-insight`, then open
`http://localhost:5540`. When adding the Redis connection in the UI, use host
`redis` and port `6379`.

Copy `.env.example` to `.env` and set the values for your environment. Runtime
settings are parsed and validated in `src/config/config.ts`. Configure `PORT`,
`SERVICE_NAME`, `NODE_ENV`, `LOG_LEVEL`, `REQUEST_BODY_LIMIT`, and the
comma-separated `CORS_ORIGINS` allowlist there. An empty `CORS_ORIGINS`
disables cross-origin browser access.

The service uses singleton Redis and Prisma clients. Set `DATABASE_URL` to
Neon's pooled connection URL for runtime queries and `DIRECT_URL` to the direct
connection URL for Prisma CLI commands. Replace the sample values in `.env`
with your Neon credentials; percent-encode special characters in passwords.

The service uses a single Redis client configured by `REDIS_URL`. For Docker
Compose, set it to `redis://redis:6379` when the Redis service is named `redis`;
for local development, the example uses `redis://localhost:6379`. Redis must be
available before the service starts.
`REDIS_RECONNECT_BASE_DELAY_MS`, `REDIS_RECONNECT_MAX_DELAY_MS`, and
`REDIS_RECONNECT_JITTER_MS` tune reconnect backoff.

`API_RATE_LIMIT_WINDOW_MS` and `API_RATE_LIMIT_MAX_REQUESTS` control the
general API limiter. `OTP_RATE_LIMIT_WINDOW_SECONDS`,
`OTP_RATE_LIMIT_MAX_REQUESTS`, and `OTP_TTL_SECONDS` control OTP issuance and
session expiry; the TTL applies to both the Redis OTP session and the
`otp_session_id` browser cookie. Set `HMAC_SECRET` to a random secret of at
least 32 characters; OTP generation fails when it is missing or too short.

Email delivery uses Resend by default. Configure `RESEND_API_KEY` and
`RESEND_FROM_EMAIL` to keep using Resend. Set `EMAIL_PROVIDER=smtp` to use
Nodemailer with SMTP instead, and configure `SMTP_HOST`, `SMTP_PORT`,
`SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`.

Access and refresh JWTs use separate `ACCESS_TOKEN_SECRET` and
`REFRESH_TOKEN_SECRET` values; set each to a distinct random secret of at
least 32 characters. `ACCESS_TOKEN_TTL_SECONDS` and
`REFRESH_TOKEN_TTL_SECONDS` configure their lifetimes (defaults: 900 and
604800 seconds). The token helpers are in `src/utils/auth.ts`.

Google sign-in requires `GOOGLE_CLIENT_ID` to match the ID token audience. The
`POST /api/v1/auth/google` endpoint verifies the token, links or creates the
local account, then sets the service's access and refresh cookies. See
[Google account linking and concurrency](./docs/google-account-linking.md) for
the account-linking policy, race handling, and alternatives.

## Middleware

The app includes Helmet security headers, an explicit CORS allowlist, HTTP
parameter-pollution protection, a JSON/urlencoded request-size limit,
API rate limiting, compression, structured Winston logs (including HTTP access
logs), 404 handling, and centralized error responses. Set `LOG_LEVEL` to
configure log verbosity. The default rate limiter uses in-memory storage;
configure a shared store before deploying multiple service instances.
Errors return a stable machine-readable `code`; use `AppErrors` from
`src/utils/errors.ts` to provide an application-specific code and HTTP status.

## Endpoints

- `GET /api/v1/health` — basic liveness response

## Scripts

- `npm run dev` — run TypeScript with automatic reloads
- `npm run typecheck` — type-check the source
- `npm run build` — compile TypeScript into `dist`
- `npm run db:generate` — generate the Prisma Client
- `npm start` — start the compiled service (run `npm run build` first)
