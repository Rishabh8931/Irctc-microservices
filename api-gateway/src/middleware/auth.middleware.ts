import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import asyncHandler from '../../../shared/dist/http/async-handler.js';
import {
  ForbiddenError,
  InternalServerError,
  UnauthorizedError,
} from '../../../shared/dist/http/errors.js';
import {
  isUserRole,
  setUserContext,
  type UserRole,
} from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

// Extend Express Request type so downstream middleware/proxy knows the verified user ID & RBAC role.
declare global {
  namespace Express {
    interface Request {
      userId?: string;
      userRole?: UserRole;
    }
  }
}

const TOKEN_ISSUER = 'irctc-user-service';

// Extracts the JWT access token from either the HTTP-only cookie or the Authorization Bearer header.
function extractAccessToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.access_token;
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return undefined;
}

// Factory returning an Express middleware that verifies HS256 access tokens and attaches req.userId.
export function createGatewayAuthMiddleware(
  accessTokenSecret: string | undefined = config.auth.accessTokenSecret,
): RequestHandler {
  return asyncHandler((req, _res, next) => {
    // Fail explicitly if the gateway was misconfigured without ACCESS_TOKEN_SECRET.
    if (!accessTokenSecret) {
      logger.error('Gateway auth misconfigured: ACCESS_TOKEN_SECRET is missing', {
        path: req.originalUrl,
      });
      throw new InternalServerError(
        'ACCESS_TOKEN_SECRET is not configured on API gateway',
        'AUTH_CONFIG_MISSING',
      );
    }

    const token = extractAccessToken(req);
    if (!token) {
      logger.debug('Gateway auth rejected: missing access token', {
        method: req.method,
        path: req.originalUrl,
      });
      throw new UnauthorizedError('Access token is required', 'ACCESS_TOKEN_REQUIRED');
    }

    // Verify token signature, issuer, and claim shape; attach userId for the proxy layer.
    try {
      const decoded = jwt.verify(token, accessTokenSecret, {
        algorithms: ['HS256'],
        issuer: TOKEN_ISSUER,
      });

      if (
        typeof decoded === 'string' ||
        typeof decoded.sub !== 'string' ||
        decoded.sub.length === 0 ||
        decoded.tokenType !== 'access'
      ) {
        throw new Error('Invalid token claims');
      }

      const role = decoded.role === undefined ? 'USER' : decoded.role;
      if (!isUserRole(role)) {
        throw new Error('Invalid token role');
      }

      // Verified identity aur role ko request + AsyncLocalStorage me store karte hain taaki proxy upstream bhej sake.
      req.userId = decoded.sub;
      req.userRole = role;
      req.headers['x-user-id'] = decoded.sub;
      req.headers['x-user-role'] = role;
      setUserContext({ userId: decoded.sub, role });
      logger.debug('Gateway JWT authenticated', {
        userId: decoded.sub,
        role,
        method: req.method,
        path: req.originalUrl,
      });
      next();
    } catch (error) {
      logger.warn('Gateway auth rejected: invalid or expired access token', {
        method: req.method,
        path: req.originalUrl,
        reason: error instanceof Error ? error.message : 'invalid_token',
      });
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    }
  });
}

// Default auth middleware instance configured from gateway env.
export const requireAuth = createGatewayAuthMiddleware();

// RBAC Guard: verify karta hai ki logged-in user ka role allowedRoles me hai, warna 403 ForbiddenError deta hai.
export function requireRoles(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.userRole || !allowedRoles.includes(req.userRole)) {
      logger.warn('Gateway RBAC rejected request', {
        userId: req.userId,
        userRole: req.userRole,
        requiredRoles: allowedRoles,
        method: req.method,
        path: req.originalUrl,
      });
      next(
        new ForbiddenError(
          'You do not have permission to access this resource',
          'FORBIDDEN',
        ),
      );
      return;
    }

    next();
  };
}

