import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import { ApiResponse } from '../../shared/dist/http/api-response.js';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';
import { config } from './config/config.ts';
import { requireAdminRole, requireUserContext } from './middleware/context.middleware.ts';
import corsMiddleware from './middleware/cors.middleware.ts';
import errorHandler from './middleware/error-handler.middleware.ts';
import notFoundHandler from './middleware/not-found.middleware.ts';
import { apiLimiter } from './middleware/rate-limit.middleware.ts';
import reqLogger from './middleware/req-logger.middleware.ts';
import apiRouter from './routes/index.ts';

const app = express();

// api-gateway ke peeche chalne par real client IP (X-Forwarded-For) aur protocol sahi read karne ke liye
app.set('trust proxy', config.app.trustProxy);
// Security best practice: response headers me "X-Powered-By: Express" chhupata hai
app.disable('x-powered-by');

// Security aur performance middleware stack:
// - helmet: XSS/clickjacking/MIME-sniffing jaise security HTTP headers lagata hai
// - corsMiddleware: sirf allowed frontend origins se browser requests accept karta hai
// - hpp: duplicate query parameters (?id=1&id=2) se hone wale parameter pollution attacks rokta hai
// - compression: response body ko gzip karke network payload chhota karta hai
app.use(helmet());
app.use(corsMiddleware);
app.use(hpp());
app.use(compression());

// Shared requestContextMiddleware har request ka x-request-id aur gateway ka x-user-id AsyncLocalStorage me save karta hai,
// jisse controllers/services kahin bhi getRequestId() aur getUserContext() call kar sakte hain.
app.use(requestContextMiddleware);
app.use(reqLogger);

// JSON aur URL-encoded body parsing size limit ke sath (large payload DoS se bachav) + cookie parser
app.use(express.json({ limit: config.app.requestBodyLimit }));
app.use(express.urlencoded({ extended: false, limit: config.app.requestBodyLimit }));
app.use(cookieParser());

// Health probe: rate limiter aur auth context check se pehle lagaya hai taaki Docker/gateway health checks block na hon
app.get('/health', (_req, res) => {
  res.status(200).json(ApiResponse.ok({ status: 'ok', service: config.app.name }));
});

// /admins prefix api-gateway aur frontend ke URLs se match karta hai.
// Har request pehle rate-limit check karti hai, phir gateway user context (401) + ADMIN role (403) verify karke routes par jati hai.
app.use('/admins', apiLimiter, requireUserContext, requireAdminRole, apiRouter);

// Unmatched routes ko 404 aur thrown errors ko consistent JSON response me convert karta hai (hamesha end me lagte hain)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
