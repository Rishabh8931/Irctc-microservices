import rateLimit from 'express-rate-limit';
import { config } from '../config/config.ts';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';

export const apiLimiter = rateLimit({
  windowMs: config.apiRateLimit.windowMs,
  limit: config.apiRateLimit.maxRequests,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json(
      ApiResponse.fail('Too many requests, please try again later', 'RATE_LIMIT_EXCEEDED'),
    );
  },
});
