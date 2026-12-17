# IRCTC Microservices Ticket Booking System

An event-driven, microservices-based railway ticket booking platform built with TypeScript, Node.js, Express, PostgreSQL (Neon + Prisma), Redis, Apache Kafka, and React (Vite + Tailwind CSS).

---

## Architecture Overview

```text
+--------------------+        HTTP / Cookies         +-------------------------+
|                    |  -------------------------->  |      user-service       |
|  frontend (React)  |   /api/v1/auth/*  (port 4001) |  Auth, OTP, JWT, OAuth  |
|    (port 3000)     |                               +------------+------------+
+--------------------+                                            |
                                             +--------------------+--------------------+
                                             |                    |                    |
                                             v                    v                    v
                                    +----------------+   +----------------+   +----------------+
                                    |  PostgreSQL    |   |     Redis      |   |  Apache Kafka  |
                                    | (Neon + Prisma)|   | OTP & Refresh  |   |   (port 9092)  |
                                    +----------------+   +----------------+   +--------+-------+
                                                                                       |
                                                                notification.* topics  |  dlq.notification-service
                                                                                       v
                                                                              +--------+---------------+
                                                                              |  notification-service  |
                                                                              |  Kafka Consumer +      |
                                                                              |  Email (SMTP / Resend) |
                                                                              |      (port 4002)       |
                                                                              +------------------------+

                    +---------------------------------------------------+
                    |                 shared/ package                   |
                    |  config · constants · events · http · logging     |
                    |             messaging (Kafka & x-request-id)      |
                    +---------------------------------------------------+
                       ^                                             ^
                       |                                             |
                  user-service                             notification-service
```

### Key Architectural Principles
- **Single source of truth (`shared/`)**: Cross-service concerns — env parsing, Kafka topic names, typed event payloads, structured Winston logging, correlation ID propagation (`AsyncLocalStorage` + `x-request-id`), HTTP error classes, `ApiResponse` envelopes, and Express error/access-log middleware — live once in `shared/` instead of being duplicated per microservice.
- **Event-driven email delivery**: `user-service` never blocks user requests on SMTP/Resend calls. It publishes OTP and welcome events to Kafka (`notification.otp-email`, `notification.welcome-email`), and `notification-service` consumes, validates, retries up to `DLQ_MAX_RETRIES` (`3`), and delivers emails asynchronously — routing poison or exhausted messages to `dlq.notification-service`.
- **End-to-end request correlation**: `requestContextMiddleware` assigns/propagates `x-request-id` across HTTP requests and `kafkaHeaders()` / `requestIdFromKafka()` carry that ID through Kafka headers into `notification-service` logs and DLQ payloads.

---

## Repository Folder Structure

```text
irctc/
├── docker-compose.yml              # Local Redis, RedisInsight, Zookeeper, Kafka, and Kafka UI
├── package.json                    # Root shared tooling dependencies (express, kafkajs, @types/*)
├── pnpm-lock.yaml
├── README.md                       # Project-wide documentation (this file)
│
├── shared/                         # Shared cross-service library (compiled to shared/dist/)
│   ├── package.json                # Subpath exports: ./config/*, ./constants/*, ./events/*, ./http/*, ./logging/*, ./messaging/*
│   ├── tsconfig.json
│   └── src/
│       ├── config/
│       │   └── env.ts              # Env readers/validators (readOptionalEnv, readPositiveInteger, readPort, readBoolean, readLogLevel, readCsvEnv)
│       ├── constants/
│       │   └── kafka-topics.ts     # Centralized KAFKA_TOPICS map & DLQ_MAX_RETRIES (3)
│       ├── events/
│       │   └── notification.events.ts # Typed Kafka payloads (OtpEmailEvent, WelcomeEmailEvent, BookingEmailEvent, PaymentEmailEvent, DlqEnvelope)
│       ├── http/
│       │   ├── api-response.ts     # Standardized ApiResponse envelope (ok, created, accepted, paginated, fail)
│       │   ├── async-handler.ts    # Express async controller wrapper forwarding rejections to error middleware
│       │   ├── errors.ts           # AppError hierarchy (BadRequestError, UnauthorizedError, ForbiddenError, NotFoundError, ConflictError, ValidationError, TooManyRequestsError, InternalServerError)
│       │   └── middleware.ts       # Shared Express middleware (createErrorHandler, createRequestLogger, notFoundHandler)
│       ├── logging/
│       │   └── logger.ts           # createServiceLogger({ serviceName, level }) with automatic x-request-id injection
│       ├── messaging/
│       │   ├── kafka.ts            # createKafkaClient({ clientId, brokers, logLevel?, retry? })
│       │   └── request-context.ts  # AsyncLocalStorage requestId context, Express middleware, Axios interceptor, Kafka header helpers
│       └── utils/
│           └── requestContext.ts   # Backwards-compatible re-export of ../messaging/request-context.js
│
├── user-service/                   # Authentication & user identity microservice (port 4001)
│   ├── .env.example                # Environment variable template
│   ├── docker-compose.yml          # Standalone Redis + RedisInsight compose file
│   ├── package.json
│   ├── prisma.config.ts            # Prisma CLI configuration (DIRECT_URL)
│   ├── tsconfig.json
│   ├── README.md                   # User-service documentation
│   ├── docs/                       # Architecture notes (e.g. google-account-linking.md)
│   ├── prisma/
│   │   ├── schema.prisma           # User & AuthProvider models (PostgreSQL)
│   │   └── migrations/             # Prisma SQL migrations
│   ├── src/
│   │   ├── server.ts               # Startup (Redis + Neon Prisma warmup), HTTP listen, graceful shutdown
│   │   ├── app.ts                  # Express app (helmet, cors, hpp, compression, requestContext, rate-limit, routes, error middleware)
│   │   ├── config/
│   │   │   ├── config.ts           # Validated service config using shared/config/env
│   │   │   ├── kafka.ts            # Kafka client & producer lifecycle
│   │   │   ├── logger.ts           # Service logger instance via shared/logging/logger
│   │   │   ├── prisma.ts           # Neon serverless PrismaClient singleton (with transaction maxWait & warmup)
│   │   │   └── redis.ts            # Redis client + atomic Lua script for refresh-token rotation
│   │   ├── controllers/
│   │   │   ├── auth.controller.ts  # HTTP handlers for OTP, login, Google OAuth, profile, token rotation
│   │   │   └── health.controller.ts # /api/v1/health endpoint
│   │   ├── kafka/
│   │   │   └── producer/
│   │   │       └── notification.producer.ts # Publishes OTP & welcome email events to Kafka
│   │   ├── middleware/
│   │   │   └── rate-limit.middleware.ts     # Express rate limiter using shared ApiResponse
│   │   ├── repository/
│   │   │   └── user.repository.ts  # PrismaUserRepository (including advisory-locked Google account linking)
│   │   ├── routes/
│   │   │   ├── index.ts            # Mounts health & auth routers under /api/v1
│   │   │   ├── health.routes.ts
│   │   │   └── auth.routes.ts      # Wires AuthService, NotificationProducer, and AuthController
│   │   ├── services/
│   │   │   └── auth.service.ts     # Core auth business logic (OTP, login, refresh rotation, Google ID token verification)
│   │   ├── types/
│   │   │   └── auth.ts             # Auth domain types & DTOs
│   │   └── utils/
│   │       ├── auth.ts             # JWT access & refresh token signing/verification
│   │       ├── deviceFingerprint.ts # Deterministic SHA-256 device ID from request IP/headers
│   │       ├── otp.ts              # HMAC-signed OTP generation, Redis rate limiting, and attempt-limited verification
│   │       ├── password.ts         # Scrypt password hashing & constant-time verification
│   │       └── validations/
│   │           └── user.validation.ts # Zod registration & OTP schemas
│   └── test/                       # node:test unit tests
│
├── notification-service/           # Event-driven email consumer microservice (port 4002)
│   ├── .env.example                # Environment variable template
│   ├── package.json
│   ├── tsconfig.json
│   ├── README.md                   # Notification-service documentation
│   ├── src/
│   │   ├── server.ts               # Starts Kafka consumer, exposes GET /health, handles graceful shutdown
│   │   ├── config/
│   │   │   ├── config.ts           # Validated Kafka & email provider config using shared/config/env
│   │   │   ├── kafka.ts            # Kafka client, consumer group, DLQ producer, topic pre-creation
│   │   │   └── logger.ts           # Service logger instance via shared/logging/logger
│   │   ├── kafka/
│   │   │   └── consumer/
│   │   │       └── notification.consumer.ts # Subscribes to notification.* topics, restores x-request-id, handles DLQ publishing
│   │   ├── services/
│   │   │   ├── email.service.ts    # Nodemailer (SMTP) & Resend transport delivery
│   │   │   └── notification.handler.ts # Zod payload validation, retries (up to DLQ_MAX_RETRIES), and DLQ routing
│   │   └── templates/
│   │       └── email.templates.ts  # HTML-escaped email builders for OTP, welcome, booking, and payment events
│   └── test/                       # node:test unit tests for handler, templates, retries, and DLQ
│
└── frontend/                       # React SPA client (port 3000)
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── vite.config.js              # Dev server on :3000 with /api proxy -> http://localhost:4001
    └── src/
        ├── api/                    # Axios client (auto refresh-token rotation) & domain API modules
        ├── components/             # UI primitives & feature components (admin, booking, bookings, layout, search, seats)
        ├── hooks/                  # Custom hooks (useDebounce, useBookingPolling)
        ├── pages/                  # Route pages (Home, Login, Search, SeatSelection, Booking, BookingDetail, MyBookings, Admin, NotFound)
        ├── router/                 # React Router configuration & ProtectedRoute guard
        ├── store/                  # Zustand state stores (auth, booking, search)
        └── utils/                  # Formatting, constants, Razorpay helper
```

---

## Services & Modules

| Package | Port | Responsibility | Documentation |
| --- | --- | --- | --- |
| `shared` | — | Cross-service contracts, env parsing, HTTP errors/responses/middleware, structured logger, Kafka client & `x-request-id` context | [shared/package.json](./shared/package.json) |
| `user-service` | `4001` | Registration OTPs, password login, JWT cookie sessions, refresh-token rotation, Google OAuth account linking, Kafka event publishing | [user-service/README.md](./user-service/README.md) |
| `notification-service` | `4002` | Kafka consumer for `notification.*` topics, Zod validation, retry with backoff, DLQ publishing (`dlq.notification-service`), SMTP/Resend email delivery, `/health` | [notification-service/README.md](./notification-service/README.md) |
| `frontend` | `3000` | React + Vite + Tailwind web client with Google OAuth, booking/seat UI, and `/api` dev proxy | [frontend/package.json](./frontend/package.json) |

---

## Kafka Topics & Event Flow

Centralized in [`shared/src/constants/kafka-topics.ts`](./shared/src/constants/kafka-topics.ts) with typed contracts in [`shared/src/events/notification.events.ts`](./shared/src/events/notification.events.ts):

| Topic | Producer | Consumer | Payload |
| --- | --- | --- | --- |
| `notification.otp-email` | `user-service` | `notification-service` | `{ email, otp, ttlMinutes? }` |
| `notification.welcome-email` | `user-service` | `notification-service` | `{ email, firstName?, name? }` |
| `notification.booking-email` | `booking-service` (planned) | `notification-service` | `BookingEmailEvent` |
| `notification.payment-email` | `payment-service` (planned) | `notification-service` | `PaymentEmailEvent` |
| `dlq.notification-service` | `notification-service` | Operations / DLQ inspector | `DlqEnvelope` |

---

## Getting Started Locally

### 1. Start Infrastructure (Redis, Zookeeper, Kafka, UIs)

```sh
docker compose up -d
```

- **Kafka**: `localhost:9092` (Kafka UI at `http://localhost:8080`)
- **Redis**: check port mapping in root `docker-compose.yml` (`6380:6379`) vs `user-service/docker-compose.yml` (`6379:6379`) and match `REDIS_URL` in `user-service/.env`.

### 2. Build the Shared Package

```sh
cd shared
pnpm install
pnpm run build
```

*(Running `dev`, `build`, or `typecheck` inside `user-service` or `notification-service` also automatically builds `shared` first via `build:shared`.)*

### 3. Run `user-service`

```sh
cd user-service
pnpm install
cp .env.example .env   # fill in Neon DATABASE_URL, DIRECT_URL, secrets, GOOGLE_CLIENT_ID
pnpm run db:generate
pnpm run dev           # starts on http://localhost:4001
```

### 4. Run `notification-service`

```sh
cd notification-service
pnpm install
cp .env.example .env   # configure KAFKA_BROKER and SMTP_* or RESEND_*
pnpm run dev           # starts consumer + GET /health on http://localhost:4002
```

### 5. Run `frontend`

```sh
cd frontend
pnpm install
cp .env.example .env   # set VITE_GOOGLE_CLIENT_ID and leave VITE_API_BASE_URL empty to use Vite /api proxy
pnpm run dev           # starts on http://localhost:3000
```

---

## Running Tests & Typechecks

```sh
# Shared package
cd shared && pnpm run typecheck && pnpm run build

# User service
cd user-service && pnpm run typecheck && pnpm test

# Notification service
cd notification-service && pnpm run typecheck && pnpm test

# Frontend build check
cd frontend && pnpm run build
```

