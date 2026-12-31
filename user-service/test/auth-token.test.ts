import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthTokenService } from '../src/utils/auth.ts';
import { UnauthorizedError } from '../../shared/dist/http/errors.js';

const tokens = new AuthTokenService({
  accessTokenSecret: 'access-token-secret-that-is-at-least-32-characters',
  refreshTokenSecret: 'refresh-token-secret-that-is-at-least-32-characters',
  accessTokenTtlSeconds: 60,
  refreshTokenTtlSeconds: 3600,
});

test('generates and verifies access and refresh tokens for a user with RBAC role', () => {
  const accessToken = tokens.generateAccessToken('user-123');
  const adminToken = tokens.generateAccessToken('admin-1', 'ADMIN');
  const refreshToken = tokens.generateRefreshToken('user-123');

  assert.deepEqual(tokens.verifyAccessToken(accessToken), {
    userId: 'user-123',
    role: 'USER',
    tokenType: 'access',
  });
  assert.deepEqual(tokens.verifyAccessToken(adminToken), {
    userId: 'admin-1',
    role: 'ADMIN',
    tokenType: 'access',
  });
  const verifiedRefreshToken = tokens.verifyRefreshToken(refreshToken);
  assert.equal(verifiedRefreshToken.userId, 'user-123');
  assert.equal(verifiedRefreshToken.tokenType, 'refresh');
  assert.match(verifiedRefreshToken.jti ?? '', /^[0-9a-f-]{36}$/i);
});

test('rejects invalid tokens and access/refresh token substitution', () => {
  const accessToken = tokens.generateAccessToken('user-123');
  const refreshToken = tokens.generateRefreshToken('user-123');

  assert.throws(() => tokens.verifyAccessToken(refreshToken), UnauthorizedError);
  assert.throws(() => tokens.verifyRefreshToken(accessToken), UnauthorizedError);
  assert.throws(() => tokens.verifyAccessToken('invalid'), UnauthorizedError);
});

test('requires a strong configured secret before generating tokens', () => {
  const missingSecret = new AuthTokenService({
    accessTokenSecret: undefined,
    refreshTokenSecret: 'refresh-token-secret-that-is-at-least-32-characters',
    accessTokenTtlSeconds: 60,
    refreshTokenTtlSeconds: 3600,
  });

  assert.throws(
    () => missingSecret.generateAccessToken('user-123'),
    /ACCESS_TOKEN_SECRET must be configured with at least 32 characters/,
  );
});
