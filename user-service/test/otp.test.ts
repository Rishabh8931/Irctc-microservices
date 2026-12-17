import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { OtpGenerator, type OtpRedisStore } from '../src/utils/otp.ts';
import { AppErrors, TooManyRequestsError } from '../../shared/dist/http/errors.js';
import type { PendingRegistrationMetadata } from '../src/types/auth.ts';

class MemoryOtpStore implements OtpRedisStore {
  readonly stored = new Map<string, { value: string; ttlSeconds: number }>();
  readonly counters = new Map<string, number>();
  lastRateLimitScript = '';
  lastRateLimitArguments: string[] = [];

  async eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown> {
    this.lastRateLimitScript = script;
    this.lastRateLimitArguments = options.arguments;
    const key = options.keys[0];
    if (!key) {
      throw new Error('Expected a Redis key');
    }

    const count = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, count);
    return count;
  }

  async get(key: string): Promise<string | null> {
    return this.stored.get(key)?.value ?? null;
  }

  async set(
    key: string,
    value: string,
    options: { EX: number },
  ): Promise<unknown> {
    this.stored.set(key, { value, ttlSeconds: options.EX });
    return 'OK';
  }

  async del(key: string): Promise<number> {
    const deleted = this.stored.delete(key) || this.counters.delete(key);
    return Number(deleted);
  }
}

const pendingRegistration: PendingRegistrationMetadata = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'Ada@example.com',
  passwordHash: 'stored-password-hash',
};
const testSecret = 'test-hmac-secret-with-at-least-32-characters';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

test('stores an HMAC-protected OTP session with a five-minute expiry', async () => {
  const redis = new MemoryOtpStore();
  const generator = new OtpGenerator(redis, testSecret);

  const { otp, otpSessionId } = await generator.generateAndStoreOtp(pendingRegistration);
  const session = redis.stored.get(`otp:session:${otpSessionId}`);

  assert.match(otp, /^\d{6}$/);
  assert.match(otpSessionId, /^[0-9a-f-]{36}$/i);
  assert.ok(session);
  assert.equal(session.ttlSeconds, 300);
  assert.equal(redis.stored.size, 1);
  assert.equal(redis.lastRateLimitArguments[0], '3600');
  assert.match(redis.lastRateLimitScript, /INCR/);
  assert.match(redis.lastRateLimitScript, /EXPIRE/);

  const storedPayload: unknown = JSON.parse(session.value);
  assert.ok(isRecord(storedPayload));
  const expectedHash = createHmac('sha256', testSecret)
    .update(`ada@example.com:${otp}`)
    .digest('hex');
  assert.equal(storedPayload.hashedOtp, expectedHash);
  assert.equal(storedPayload.otp, undefined);
  assert.equal(storedPayload.email, pendingRegistration.email);
  assert.equal(storedPayload.passwordHash, pendingRegistration.passwordHash);
});

test('rejects OTP requests after five in the one-hour window', async () => {
  const redis = new MemoryOtpStore();
  const generator = new OtpGenerator(redis, testSecret);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await generator.generateAndStoreOtp(pendingRegistration);
  }

  await assert.rejects(
    generator.generateAndStoreOtp(pendingRegistration),
    (error: unknown) =>
      error instanceof TooManyRequestsError &&
      error.code === 'OTP_RATE_LIMIT_EXCEEDED',
  );
  assert.equal(redis.stored.size, 5);
});

test('verifies an OTP and consumes its session', async () => {
  const redis = new MemoryOtpStore();
  const generator = new OtpGenerator(redis, testSecret);
  const { otp, otpSessionId } =
    await generator.generateAndStoreOtp(pendingRegistration);

  const verifiedRegistration = await generator.verifyOtp(otpSessionId, otp);

  assert.deepEqual(verifiedRegistration, pendingRegistration);
  assert.equal(await redis.get(`otp:session:${otpSessionId}`), null);
  await assert.rejects(
    generator.verifyOtp(otpSessionId, otp),
    (error: unknown) =>
      error instanceof AppErrors && error.code === 'INVALID_OTP',
  );
});

test('limits OTP verification to five attempts', async () => {
  const redis = new MemoryOtpStore();
  const generator = new OtpGenerator(redis, testSecret);
  const { otp, otpSessionId } =
    await generator.generateAndStoreOtp(pendingRegistration);
  const incorrectOtp = otp === '000000' ? '000001' : '000000';

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await assert.rejects(
      generator.verifyOtp(otpSessionId, incorrectOtp),
      (error: unknown) =>
        error instanceof AppErrors && error.code === 'INVALID_OTP',
    );
  }

  await assert.rejects(
    generator.verifyOtp(otpSessionId, incorrectOtp),
    (error: unknown) =>
      error instanceof AppErrors && error.code === 'OTP_ATTEMPTS_EXCEEDED',
  );
  assert.equal(await redis.get(`otp:session:${otpSessionId}`), null);
});

test('requires a configured-strength HMAC secret', () => {
  assert.throws(() => new OtpGenerator(new MemoryOtpStore(), 'short'), {
    message: 'HMAC_SECRET must contain at least 32 characters',
  });
});
