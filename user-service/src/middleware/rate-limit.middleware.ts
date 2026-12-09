import rateLimit from 'express-rate-limit';
import { ApiResponse } from '../utils/api-response.ts';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: ApiResponse.fail('Too many requests, please try again later', 'RATE_LIMIT_EXCEEDED'),
});
