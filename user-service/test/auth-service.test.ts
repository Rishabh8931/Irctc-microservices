import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { User } from '../src/generated/prisma/client.ts';
import {
  AuthService,
  type PendingRegistrationMetadata,
} from '../src/services/auth.service.ts';
import type { CreateUserData, UserRepository } from '../src/repository/user.repository.ts';

const pendingRegistration: PendingRegistrationMetadata = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  passwordHash: 'scrypt$v1$salt$hash',
};

test('creates the user with verified email and the pending password hash after OTP verification', async () => {
  let createdData: CreateUserData | undefined;
  let welcomeEmail: { email: string; name: string } | undefined;
  const user: User = {
    id: 'user-1',
    firstName: pendingRegistration.firstName,
    lastName: pendingRegistration.lastName,
    email: pendingRegistration.email,
    password: pendingRegistration.passwordHash,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const userRepository: UserRepository = {
    async create(data) {
      createdData = data;
      return user;
    },
    async findById() {
      return null;
    },
    async findByEmail() {
      return null;
    },
    async updatePassword() {
      return user;
    },
    async markEmailVerified() {
      return user;
    },
    async authProviderRepo() {
      return user;
    },
  };
  const authService = new AuthService({
    userRepository,
    passwordService: { async hashPassword(password) { return password; } },
    otpGenerator: {
      generate: () => '123456',
      async generateAndStoreOtp() {
        return { otp: '123456', otpSessionId: 'session-1' };
      },
      async verifyOtp() {
        return pendingRegistration;
      },
    },
    async sendOtpEmail() {},
    async sendWelcomeEmail(email, name) {
      welcomeEmail = { email, name };
    },
  });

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
    name: pendingRegistration.firstName,
  });
});

test('sendOtp forwards email, otp, and ttlMinutes to sendOtpEmail', async () => {
  let sentArgs: { email: string; otp: string; ttlMinutes?: number } | undefined;
  const user: User = {
    id: 'user-1',
    firstName: pendingRegistration.firstName,
    lastName: pendingRegistration.lastName,
    email: pendingRegistration.email,
    password: pendingRegistration.passwordHash,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const userRepository: UserRepository = {
    async create() {
      return user;
    },
    async findById() {
      return null;
    },
    async findByEmail() {
      return null;
    },
    async updatePassword() {
      return user;
    },
    async markEmailVerified() {
      return user;
    },
    async authProviderRepo() {
      return user;
    },
  };
  const authService = new AuthService({
    userRepository,
    passwordService: {
      async hashPassword(password) {
        return `hashed:${password}`;
      },
      async verifyPassword() {
        return true;
      },
    },
    otpGenerator: {
      generate: () => '654321',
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
      verifyAccessToken: () => ({ userId: 'user-1', type: 'access' }),
      verifyRefreshToken: () => ({ userId: 'user-1', type: 'refresh', jti: 'jti-1' }),
    },
    redis: {
      async storeTokens() {},
      async get() { return null; },
      async del() { return 0; },
      async set() {},
      async rotateStoredToken() { return true; },
    },
    async sendOtpEmail(email, otp, ttlMinutes) {
      sentArgs = { email, otp, ttlMinutes };
    },
    async sendWelcomeEmail() {},
  });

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
