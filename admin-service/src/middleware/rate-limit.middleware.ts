import rateLimit from 'express-rate-limit';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// Service-level IP rate limiter: gateway ke alawa admin-service ko khud bhi flood/DoS attacks se bachata hai.
// Limit cross hone par shared ApiResponse.fail format me 429 JSON return karta hai.
export const apiLimiter = rateLimit({
  windowMs: config.apiRateLimit.windowMs,
  limit: config.apiRateLimit.maxRequests,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn('Admin service rate limit exceeded', {
      ip: req.ip,
      method: req.method,
      path: req.originalUrl,
    });
    res.status(429).json(
      ApiResponse.fail('Too many requests, please try again later', 'RATE_LIMIT_EXCEEDED'),
    );
  },
});
