import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnauthorizedError } from '../../shared/dist/http/errors.js';
import type { User } from '../src/generated/prisma/client.ts';
import type { CreateUserData, UserRepository } from '../src/repository/user.repository.ts';
import {
  AuthService,
  type PendingRegistrationMetadata,
} from '../src/services/auth.service.ts';

const pendingRegistration: PendingRegistrationMetadata = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  passwordHash: 'scrypt$v1$salt$hash',
};

function createUserRepository(
  onCreate?: (data: CreateUserData) => void,
  existingUser: User | null = null,
): UserRepository {
  const user: User = {
    id: 'user-1',
    firstName: pendingRegistration.firstName,
    lastName: pendingRegistration.lastName,
    email: pendingRegistration.email,
    password: pendingRegistration.passwordHash,
    emailVerified: true,
    role: 'USER',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return {
    async create(data) {
      onCreate?.(data);
      return user;
    },
    async findById() {
      return existingUser;
    },
    async findByEmail() {
      return existingUser;
    },
    async updateProfile() {
      return existingUser;
    },
    async deleteById() {
      return existingUser !== null;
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
}

function createAuthServiceDeps(overrides: {
  onCreate?: (data: CreateUserData) => void;
  onSendOtpEmail?: (email: string, otp: string, ttlMinutes?: number) => void;
  onSendWelcomeEmail?: (email: string, firstName: string) => void;
}) {
  return {
    userRepository: createUserRepository(overrides.onCreate),
    passwordService: {
      async hashPassword(password: string) {
        return `hashed:${password}`;
      },
      async verifyPassword() {
        return true;
      },
    },
    otpGenerator: {
      generate: () => '123456',
      async generateAndStoreOtp() {
        return { otp: '654321', otpSessionId: 'session-2' };
      },
      async verifyOtp() {
        return pendingRegistration;
      },
    },
    authTokenService: {
      generateAccessToken: () => 'access',
      generateRefreshToken: () => 'refresh',
      verifyAccessToken: () => ({ userId: 'user-1', tokenType: 'access' as const }),
      verifyRefreshToken: () => ({ userId: 'user-1', tokenType: 'refresh' as const, jti: 'jti-1' }),
    },
    redis: {
      async storeTokens() {},
      async get() { return null; },
      async del() { return 0; },
      async set() {},
      async rotateStoredToken() { return true; },
    },
    notificationProducer: {
      async initialize() {},
      async sendMessage() { return []; },
      async sendOtpEmail(email: string, otp: string, ttlMinutes?: number) {
        overrides.onSendOtpEmail?.(email, otp, ttlMinutes);
        return [];
      },
      async sendWelcomeEmail(email: string, firstName: string) {
        overrides.onSendWelcomeEmail?.(email, firstName);
        return [];
      },
    } as never,
  };
}

test('creates the user with verified email and the pending password hash after OTP verification', async () => {
  let createdData: CreateUserData | undefined;
  let welcomeEmail: { email: string; firstName: string } | undefined;

  const authService = new AuthService(
    createAuthServiceDeps({
      onCreate: (data) => {
        createdData = data;
      },
      onSendWelcomeEmail: (email, firstName) => {
        welcomeEmail = { email, firstName };
      },
    }),
  );

  await authService.verifyOtp('session-1', '123456');

  assert.deepEqual(createdData, {
    firstName: pendingRegistration.firstName,
    lastName: pendingRegistration.lastName,
    email: pendingRegistration.email,
    passwordHash: pendingRegistration.passwordHash,
    emailVerified: true,
  });
  assert.deepEqual(welcomeEmail, {
    email: pendingRegistration.email,
    firstName: pendingRegistration.firstName,
  });
});

test('sendOtp forwards email, otp, and ttlMinutes to notificationProducer.sendOtpEmail', async () => {
  let sentArgs: { email: string; otp: string; ttlMinutes?: number } | undefined;

  const authService = new AuthService(
    createAuthServiceDeps({
      onSendOtpEmail: (email, otp, ttlMinutes) => {
        sentArgs = { email, otp, ttlMinutes };
      },
    }),
  );

  const result = await authService.sendOtp({
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    password: 'StrongPassword1!',
  });

  assert.deepEqual(result, { otpSessionId: 'session-2' });
  assert.deepEqual(sentArgs, {
    email: 'ada@example.com',
    otp: '654321',
    ttlMinutes: 5,
  });
});
