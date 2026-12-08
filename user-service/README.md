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

The development server listens on port `4001` by default. Configure `PORT` and
the comma-separated `CORS_ORIGINS` allowlist in `.env` as needed. An empty
`CORS_ORIGINS` disables cross-origin browser access.

The service uses singleton Redis and Prisma clients. Set `DATABASE_URL` to
Neon's pooled connection URL for runtime queries and `DIRECT_URL` to the direct
connection URL for Prisma CLI commands. Replace the sample values in `.env`
with your Neon credentials; percent-encode special characters in passwords.

The service uses a single Redis client configured by `REDIS_URL`. For Docker
Compose, set it to `redis://redis:6379` when the Redis service is named `redis`;
for local development, the example uses `redis://localhost:6379`. Redis must be
available before the service starts.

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
