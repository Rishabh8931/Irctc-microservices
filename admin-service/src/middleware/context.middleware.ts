import type { RequestHandler } from 'express';
import { getUserContext, type UserRole } from '../../../shared/dist/messaging/request-context.js';
import logger from '../config/logger.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.ts';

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

// Defense-in-depth RBAC Guard: gateway ke alawa admin-service khud bhi verify karta hai
// ki forwarded x-user-role allowedRoles (jaise 'ADMIN') me se hi ho, warna 403 ForbiddenError deta hai.
export function requireRoles(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    const userContext = getUserContext();
    if (!userContext?.role || !allowedRoles.includes(userContext.role)) {
      logger.warn('Rejected request with insufficient role in admin-service', {
        userId: userContext?.userId,
        role: userContext?.role,
        requiredRoles: allowedRoles,
        method: req.method,
        path: req.originalUrl,
      });
      next(new ForbiddenError('Admin access is required', 'FORBIDDEN'));
      return;
    }

    next();
  };
}

// Pre-configured ADMIN-only middleware for /admins/* routes.
export const requireAdminRole = requireRoles('ADMIN');
