import type { Request, RequestHandler } from 'express';
import asyncHandler from '../../../shared/dist/http/async-handler.js';
import { UnauthorizedError } from '../../../shared/dist/http/errors.js';
import { AuthTokenService } from '../utils/auth.ts';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

function extractAccessToken(req: Request): string {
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

  throw new UnauthorizedError(
    'Access token is required',
    'ACCESS_TOKEN_REQUIRED',
  );
}

/**
 * Verifies the caller's access token (cookie or Bearer header) and attaches `req.userId`.
 */
export function createAuthMiddleware(
  authTokenService: Pick<AuthTokenService, 'verifyAccessToken'>,
): RequestHandler {
  return asyncHandler((req, _res, next) => {
    const accessToken = extractAccessToken(req);
    const payload = authTokenService.verifyAccessToken(accessToken);

    req.userId = payload.userId;
    next();
  });
}

export const requireAuth = createAuthMiddleware(new AuthTokenService());

