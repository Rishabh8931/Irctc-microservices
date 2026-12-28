import type { RequestHandler } from 'express';
import { UnauthorizedError } from '../../../shared/dist/http/errors.js';
import { getUserContext } from '../../../shared/dist/messaging/request-context.js';
import logger from '../config/logger.ts';

// Gateway Auth Guard: admin-service khud JWT verify nahi karta (yeh kaam api-gateway karta hai).
// Yeh middleware shared getUserContext() se check karta hai ki api-gateway ne verified `x-user-id` bheja hai ya nahi.
// Agar koi direct admin-service ko bina gateway auth ke hit kare toh turant 401 reject kar deta hai.
export const requireUserContext: RequestHandler = (req, _res, next) => {
  const userContext = getUserContext();
  if (!userContext?.userId) {
    logger.warn('Rejected request missing gateway user context', {
      method: req.method,
      path: req.originalUrl,
    });
    next(new UnauthorizedError('Access token is required', 'ACCESS_TOKEN_REQUIRED'));
    return;
  }

  next();
};
