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
