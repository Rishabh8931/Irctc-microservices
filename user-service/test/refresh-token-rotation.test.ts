import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { User } from '../src/generated/prisma/client.ts';
import { AuthService } from '../src/services/auth.service.ts';
import type { UserRepository } from '../src/repository/user.repository.ts';
import { UnauthorizedError } from '../../shared/dist/http/errors.js';

const user: User = {
  id: 'user-123',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  password: 'stored-hash',
  emailVerified: true,
  role: 'USER',
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  updatedAt: new Date('2025-01-02T00:00:00.000Z'),
};

function createAuthService(
  initialTokenId = 'current-jti',
  acceptRotation = true,
) {
  let storedTokenId: string | null = initialTokenId;
  const userRepository: UserRepository = {
    async create() {
      return user;
    },
    async findById(id) {
      return id === user.id ? user : null;
    },
    async findByEmail() {
      return user;
    },
    async updateProfile() {
      return user;
    },
    async deleteById() {
      return true;
    },
    async updatePassword() {
      return user;
    },
    async markEmailVerified() {
      return user;
    },
    async authProviderRepo() {
      return { user, isNewUser: false };
    },
  };
  const authService = new AuthService({
    userRepository,
    passwordService: {
      async hashPassword(password) { return password; },
      async verifyPassword() { return true; },
    },
    otpGenerator: {
      generate: () => '123456',
      async generateAndStoreOtp() {
        return { otp: '123456', otpSessionId: 'session-1' };
      },
      async verifyOtp() {
        throw new Error('Not used in refresh token tests');
      },
    },
    authTokenService: {
      generateAccessToken() { return 'new-access-token'; },
      generateRefreshToken() { return 'new-refresh-token'; },
      verifyAccessToken() {
        throw new Error('Not used in refresh token tests');
      },
      verifyRefreshToken(token) {
        if (token === 'old-refresh-token') {
          return {
            userId: user.id,
            jti: 'current-jti',
            tokenType: 'refresh',
          };
        }

        return {
          userId: user.id,
          jti: 'next-jti',
          tokenType: 'refresh',
        };
      },
    },
    redis: {
      async storeTokens(_key, tokenId) { storedTokenId = tokenId; },
      async get() { return storedTokenId; },
      async del() { return 0; },
      async set() {},
      async rotateStoredToken(_key, currentId, nextId) {
        if (!acceptRotation || storedTokenId !== currentId) {
          return false;
        }
        storedTokenId = nextId;
        return true;
      },
    },
    notificationProducer: {
      async initialize() {},
      async sendMessage() { return []; },
      async sendOtpEmail() { return []; },
      async sendWelcomeEmail() { return []; },
    } as never,
  });

  return {
    authService,
    getStoredTokenId: () => storedTokenId,
  };
}

test('rotates a valid refresh token and returns fresh tokens with safe user data', async () => {
  const { authService, getStoredTokenId } = createAuthService();

  const result = await authService.rotateRefreshToken(
    'old-refresh-token',
    'device-1',
  );

  assert.equal(result.accessToken, 'new-access-token');
  assert.equal(result.refreshToken, 'new-refresh-token');
  assert.equal(result.loggedInUser.id, user.id);
  assert.equal('password' in result.loggedInUser, false);
  assert.equal(getStoredTokenId(), 'next-jti');
});

test('rejects a revoked refresh token without rotating it', async () => {
  const { authService, getStoredTokenId } = createAuthService('different-jti');

  await assert.rejects(
    authService.rotateRefreshToken('old-refresh-token', 'device-1'),
    (error: unknown) =>
      error instanceof UnauthorizedError &&
      error.code === 'REFRESH_TOKEN_REVOKED',
  );
  assert.equal(getStoredTokenId(), 'different-jti');
});
