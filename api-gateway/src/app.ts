import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';
import { config } from './config/config.ts';
import type { ServiceRouteConfig } from './services/services.ts';
import corsMiddleware from './middleware/cors.middleware.ts';
import errorHandler from './middleware/error-handler.middleware.ts';
import notFoundHandler from './middleware/not-found.middleware.ts';
import reqLogger from './middleware/req-logger.middleware.ts';
import { createGatewayRouter } from './routes/index.ts';

export interface CreateAppOptions {
  routes?: readonly ServiceRouteConfig[];
  authMiddleware?: RequestHandler;
  rateLimiter?: RequestHandler;
}

// Builds and configures the Express gateway app (security, logging, routing, and error handling).
export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  // Respect X-Forwarded-* headers when running behind a load balancer or reverse proxy.
  app.set('trust proxy', config.app.trustProxy);
  app.disable('x-powered-by');

  // Security headers, CORS allowlist, query-param pollution guard, and gzip compression.
  app.use(helmet());
  app.use(corsMiddleware);
  app.use(hpp());
  app.use(compression());

  // Assign/propagate x-request-id in AsyncLocalStorage, log completed requests, and parse cookies.
  // Note: body parsers (express.json) are intentionally omitted so streams pipe cleanly to upstreams.
  app.use(requestContextMiddleware);
  app.use(reqLogger);
  app.use(cookieParser());

  // Register /health, rate limiting, and upstream service proxy routes.
  app.use(createGatewayRouter(options));

  // Catch unmatched routes as 404 and format all thrown errors into standard ApiResponse JSON.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
