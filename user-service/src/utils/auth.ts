import jwt from 'jsonwebtoken';
import { config } from '../config/config.ts';
import { UnauthorizedError } from '../../../shared/dist/http/errors.js';
import { isUserRole, type UserRole } from '../../../shared/dist/messaging/request-context.js';

const MIN_SECRET_LENGTH = 32;
const TOKEN_ISSUER = 'irctc-user-service';

export interface AuthTokenPayload {
  userId: string;
  role?: UserRole;
  jti?: string;
  tokenType: 'access' | 'refresh';
}

export interface AuthTokenConfig {
  accessTokenSecret: string | undefined;
  refreshTokenSecret: string | undefined;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
}

function getSecret(secret: string | undefined, name: string): string {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`${name} must be configured with at least 32 characters`);
  }

  return secret;
}

function readTokenPayload(
  token: string,
  expectedType: AuthTokenPayload['tokenType'],
  secret: string,
): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: TOKEN_ISSUER,
    });

    if (
      typeof decoded === 'string' ||
      typeof decoded.sub !== 'string' ||
      decoded.sub.length === 0 ||
      decoded.tokenType !== expectedType
    ) {
      throw new Error('Invalid token claims');
    }

    // Access tokens carry RBAC role; reject access tokens whose role claim is tampered or invalid.
    const role =
      expectedType === 'access'
        ? isUserRole(decoded.role)
          ? decoded.role
          : 'USER'
        : undefined;

    return {
      userId: decoded.sub,
      tokenType: expectedType,
      ...(role !== undefined ? { role } : {}),
      ...(typeof decoded.jti === 'string' ? { jti: decoded.jti } : {}),
    };
  } catch {
    throw new UnauthorizedError(
      `Invalid or expired ${expectedType} token`,
      `INVALID_${expectedType.toUpperCase()}_TOKEN`,
    );
  }
}

export class AuthTokenService {
  private readonly tokenConfig: AuthTokenConfig;

  constructor(tokenConfig: AuthTokenConfig = config.authTokens) {
    this.tokenConfig = tokenConfig;
  }

  // Access token JWT me userId ke sath RBAC role claim bhi sign karta hai taaki api-gateway role check kar sake.
  generateAccessToken(userId: string, role: UserRole = 'USER'): string {
    if (!userId.trim()) {
      throw new TypeError('userId is required to generate an access token');
    }

    const payload: AuthTokenPayload = {
      userId,
      role,
      tokenType: 'access',
    };

    return jwt.sign(
      payload,
      getSecret(this.tokenConfig.accessTokenSecret, 'ACCESS_TOKEN_SECRET'),
      {
        algorithm: 'HS256',
        subject: userId,
        issuer: TOKEN_ISSUER,
        expiresIn: this.tokenConfig.accessTokenTtlSeconds,
      },
    );
  }

  generateRefreshToken(userId: string): string {
    if (!userId.trim()) {
      throw new TypeError('userId is required to generate a refresh token');
    }
    const payload: AuthTokenPayload = {
      userId,
      jti: crypto.randomUUID(),
      tokenType: 'refresh',
    };

    return jwt.sign(
      payload,
      getSecret(this.tokenConfig.refreshTokenSecret, 'REFRESH_TOKEN_SECRET'),
      {
        algorithm: 'HS256',
        subject: userId,
        issuer: TOKEN_ISSUER,
        expiresIn: this.tokenConfig.refreshTokenTtlSeconds,
      },
    );
  }

  verifyAccessToken(token: string): AuthTokenPayload {
    return readTokenPayload(
      token,
      'access',
      getSecret(this.tokenConfig.accessTokenSecret, 'ACCESS_TOKEN_SECRET'),
    );
  }

  verifyRefreshToken(token: string): AuthTokenPayload {
    return readTokenPayload(
      token,
      'refresh',
      getSecret(this.tokenConfig.refreshTokenSecret, 'REFRESH_TOKEN_SECRET'),
    );
  }
}