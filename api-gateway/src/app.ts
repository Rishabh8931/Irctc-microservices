import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import { ApiResponse } from '../../shared/dist/http/api-response.js';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';
import { config } from './config/config.ts';
import { redisService } from './config/redis.ts';
import { serviceRoutes, type ServiceRouteConfig } from './config/services.ts';
import { requireAuth } from './middleware/auth.middleware.ts';
import corsMiddleware from './middleware/cors.middleware.ts';
import errorHandler from './middleware/error-handler.middleware.ts';
import notFoundHandler from './middleware/not-found.middleware.ts';
import { createServiceProxy } from './middleware/proxy.middleware.ts';
import { apiLimiter } from './middleware/rate-limit.middleware.ts';
import reqLogger from './middleware/req-logger.middleware.ts';

export interface CreateAppOptions {
  routes?: readonly ServiceRouteConfig[];
  authMiddleware?: RequestHandler;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const routes = options.routes ?? serviceRoutes;
  const authMiddleware = options.authMiddleware ?? requireAuth;
  const app = express();

  app.set('trust proxy', config.app.trustProxy);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(corsMiddleware);
  app.use(hpp());
  app.use(compression());
  app.use(requestContextMiddleware);
  app.use(reqLogger);
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.status(200).json(
      ApiResponse.ok({
        status: 'ok',
        service: config.app.name,
        redisConnected: redisService.getClient().isReady,
        routes: routes.map((route) => route.prefix),
      }),
    );
  });

  app.use(apiLimiter);

  // Mount upstream proxy handlers without parsing JSON bodies so streams pass through intact.
  for (const route of routes) {
    const handlers: RequestHandler[] = route.requiresAuth
      ? [authMiddleware, createServiceProxy(route)]
      : [createServiceProxy(route)];
    app.use(route.prefix, ...handlers);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
