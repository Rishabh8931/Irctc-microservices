import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import { ApiResponse } from '../../shared/dist/http/api-response.js';
import {
  createErrorHandler,
  createRequestLogger,
  notFoundHandler,
} from '../../shared/dist/http/middleware.js';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';
import { config } from './config/config.ts';
import logger from './config/logger.ts';
import { apiLimiter } from './middleware/rate-limit.middleware.ts';
import apiRouter from './routes/index.ts';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin: config.app.corsOrigins.length > 0 ? [...config.app.corsOrigins] : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Origin',
      'X-Requested-With',
      'Content-Type',
      'Accept',
      'Authorization',
      'x-request-id',
    ],
  }),
);
app.use(hpp());
app.use(compression());
app.use(requestContextMiddleware);
app.use(createRequestLogger(logger));
app.use(express.json({ limit: config.app.requestBodyLimit }));
app.use(express.urlencoded({ extended: false, limit: config.app.requestBodyLimit }));
app.use(cookieParser());
app.use('/health', (_req, res) => {
  res.status(200).json(ApiResponse.ok({ status: 'ok' }));
});
app.use('/api', apiLimiter);
app.use('/api/v1', apiRouter);
app.use(notFoundHandler);
app.use(createErrorHandler(config.app.nodeEnv, logger));

export default app;
