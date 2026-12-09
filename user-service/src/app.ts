import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import hpp from 'hpp';
import morgan from 'morgan';
import { corsOrigins, nodeEnv } from './config/config.ts';
import logger from './config/logger.ts';
import errorHandler from './middleware/error-handler.middleware.ts';
import notFound from './middleware/not-found.middleware.ts';
import { apiLimiter } from './middleware/rate-limit.middleware.ts';
import apiRouter from './routes/index.ts';
import { ApiResponse } from './utils/api-response.ts';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: corsOrigins.length > 0 ? corsOrigins : false,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    "Origin",
    "X-Requested-With",
    "Content-Type",
    "Accept",
    "Authorization",  
  ]
 }));
app.use(hpp());
app.use(compression());
app.use(
  morgan(nodeEnv === 'production' ? 'combined' : 'dev', {
    stream: {
      write: (message: string) => logger.info(message.trim(), { source: 'http' }),
    },
  }),
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use("/health",(req, res)=> {
res.json(ApiResponse.ok({ status: 'ok' }))
})
app.use('/api', apiLimiter);
app.use('/api/v1', apiRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
