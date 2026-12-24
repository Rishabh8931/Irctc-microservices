import cors from 'cors';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// Restricts cross-origin browser requests to configured CORS_ORIGINS while allowing cookies & x-request-id.
export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (no Origin header) or explicitly allowlisted browser origins.
    if (!origin || config.app.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    logger.warn('CORS blocked disallowed origin', { origin });
    callback(null, false);
  },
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

