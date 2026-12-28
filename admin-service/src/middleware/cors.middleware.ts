import cors from 'cors';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// CORS security middleware: sirf CORS_ORIGINS list ke browser origins ko allow karta hai.
// `!origin` allow isliye hai kyunki api-gateway, curl, ya server-to-server calls me browser Origin header nahi hota.
export const corsMiddleware = cors({
  origin: (origin, callback) => {
    if (!origin || config.app.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    // Anjaan origin block hone par warn log karta hai taaki frontend CORS issues debug karne me aasani ho
    logger.warn('CORS blocked disallowed origin', { origin });
    callback(null, false);
  },
  // Cookies (access_token) aur gateway headers (x-user-id, x-request-id) forward karne ke liye zaroori
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Origin',
    'X-Requested-With',
    'Content-Type',
    'Accept',
    'Authorization',
    'x-request-id',
    'x-user-id',
  ],
});

export default corsMiddleware;
