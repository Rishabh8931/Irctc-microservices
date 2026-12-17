import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import { config } from './config/config.ts';
import { requestContextMiddleware } from '../../shared/dist/utils/requestContext.js';
import errorHandler from './middleware/error-handler.middleware.ts';
import notFound from './middleware/not-found.middleware.ts';
import { apiLimiter } from './middleware/rate-limit.middleware.ts';
import reqLogger from './middleware/req-logger.middleware.ts';
import apiRouter from './routes/index.ts';
import { ApiResponse } from './utils/api-response.ts';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin: config.app.corsOrigins.length > 0 ? [...config.app.corsOrigins] : false,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Origin',
    'X-Requested-With',
    'Content-Type',
    'Accept',
    'Authorization',
  ],
}));
app.use(hpp());
app.use(compression());
app.use(requestContextMiddleware);
app.use(reqLogger);
app.use(express.json({ limit: config.app.requestBodyLimit }));
app.use(express.urlencoded({ extended: false, limit: config.app.requestBodyLimit }));
app.use(cookieParser());
app.use('/health', (_req, res) => {
  res.status(200).json(ApiResponse.ok({ status: 'ok' }));
});
app.use('/api', apiLimiter);
app.use('/api/v1', apiRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
