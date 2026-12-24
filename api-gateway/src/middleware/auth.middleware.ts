import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import asyncHandler from '../../../shared/dist/http/async-handler.js';
import { InternalServerError, UnauthorizedError } from '../../../shared/dist/http/errors.js';
import { config } from '../config/config.ts';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

const TOKEN_ISSUER = 'irctc-user-service';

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

export function createGatewayAuthMiddleware(
  accessTokenSecret: string | undefined = config.auth.accessTokenSecret,
): RequestHandler {
  return asyncHandler((req, _res, next) => {
    if (!accessTokenSecret) {
      throw new InternalServerError(
        'ACCESS_TOKEN_SECRET is not configured on API gateway',
        'AUTH_CONFIG_MISSING',
      );
    }

    const token = extractAccessToken(req);
    if (!token) {
      throw new UnauthorizedError('Access token is required', 'ACCESS_TOKEN_REQUIRED');
    }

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

      req.userId = decoded.sub;
      req.headers['x-user-id'] = decoded.sub;
      next();
    } catch {
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    }
  });
}

export const requireAuth = createGatewayAuthMiddleware();

