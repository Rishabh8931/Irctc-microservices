import cors from 'cors';
import { config } from '../config/config.ts';

export const corsMiddleware = cors({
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
});

export default corsMiddleware;

