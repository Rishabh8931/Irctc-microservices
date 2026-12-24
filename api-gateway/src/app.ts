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
}

export function createApp(options: CreateAppOptions = {}): Express {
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

  app.use(createGatewayRouter(options));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
