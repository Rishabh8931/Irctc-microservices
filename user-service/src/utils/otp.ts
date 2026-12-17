import crypto from 'node:crypto';
import { config } from '../config/config.ts';
import { redisService } from '../config/redis.ts';
import type { PendingRegistrationMetadata } from '../types/auth.ts';
import { AppErrors, TooManyRequestsError } from '../../../shared/dist/http/errors.js';

export interface OtpRedisStore {
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { EX: number },
  ): Promise<unknown>;
  del(key: string): Promise<number>;
}

const INCREMENT_RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return count
`;

const MAX_VERIFICATION_ATTEMPTS = 5;
const MIN_HMAC_SECRET_LENGTH = 32;

function isOtpSession(
  value: unknown,
): value is PendingRegistrationMetadata & { hashedOtp: string } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const session = value as Record<string, unknown>;
  return typeof session.hashedOtp === 'string' &&
    /^[\da-f]{64}$/i.test(session.hashedOtp) &&
    typeof session.firstName === 'string' &&
    typeof session.lastName === 'string' &&
    typeof session.email === 'string' &&
    typeof session.passwordHash === 'string';
}

export class OtpGenerator {
  private readonly length = 6;
  private readonly redis: OtpRedisStore;
  private readonly hmacSecret: string;

  constructor(
    redis: OtpRedisStore = redisService.getClient(),
    hmacSecret = config.otp.hmacSecret,
  ) {
    if (!hmacSecret || hmacSecret.length < MIN_HMAC_SECRET_LENGTH) {
      throw new Error('HMAC_SECRET must contain at least 32 characters');
    }

    this.redis = redis;
    this.hmacSecret = hmacSecret;
  }

  private hmacFor(email: string, otp: string): string {
    return crypto.createHmac('sha256', this.hmacSecret)
      .update(`${email.toLowerCase()}:${otp}`)
      .digest('hex');
  }

  generate(): string {
    const range = 10 ** this.length;
    return crypto.randomInt(range).toString().padStart(this.length, '0');
  }

  async generateAndStoreOtp(
    meta: PendingRegistrationMetadata,
  ): Promise<{ otp: string; otpSessionId: string }> {
    const email = meta.email.toLowerCase();
    const countResult = await this.redis.eval(INCREMENT_RATE_LIMIT_SCRIPT, {
      keys: [`otp:rate:${email}`],
      arguments: [String(config.otp.rateLimitWindowSeconds)],
    });

    if (typeof countResult !== 'number' || !Number.isSafeInteger(countResult)) {
      throw new TypeError('Redis returned an invalid OTP request count');
    }

    if (countResult > config.otp.rateLimitMaxRequests) {
      throw new TooManyRequestsError(
        'Too many OTP requests. Please try again later.',
        'OTP_RATE_LIMIT_EXCEEDED',
      );
    }

    const otp = this.generate();
    const otpSessionId = crypto.randomUUID();
    const hashedOtp = this.hmacFor(email, otp);

    await this.redis.set(
      `otp:session:${otpSessionId}`,
      JSON.stringify({ hashedOtp, ...meta }),
      { EX: config.otp.ttlSeconds },
    );

    return { otp, otpSessionId };
  }

  async verifyOtp(
    otpSessionId: string,
    otp: string,
  ): Promise<PendingRegistrationMetadata> {
    const sessionKey = `otp:session:${otpSessionId}`;
    const serializedSession = await this.redis.get(sessionKey);

    if (!serializedSession) {
      throw new AppErrors('Invalid or expired verification code', 401, 'INVALID_OTP');
    }

    const session: unknown = JSON.parse(serializedSession);
    if (!isOtpSession(session)) {
      throw new Error('Redis returned an invalid OTP session');
    }

    const attemptKey = `otp:attempts:${otpSessionId}`;
    const attemptResult = await this.redis.eval(INCREMENT_RATE_LIMIT_SCRIPT, {
      keys: [attemptKey],
      arguments: [String(config.otp.ttlSeconds)],
    });

    if (typeof attemptResult !== 'number' || !Number.isSafeInteger(attemptResult)) {
      throw new TypeError('Redis returned an invalid OTP verification count');
    }

    if (attemptResult > MAX_VERIFICATION_ATTEMPTS) {
      await this.redis.del(sessionKey);
      await this.redis.del(attemptKey);
      throw new AppErrors(
        'Too many verification attempts. Request a new code.',
        429,
        'OTP_ATTEMPTS_EXCEEDED',
      );
    }

    const expectedHash = Buffer.from(this.hmacFor(session.email, otp), 'hex');
    const storedHash = Buffer.from(session.hashedOtp, 'hex');

    if (!crypto.timingSafeEqual(expectedHash, storedHash)) {
      throw new AppErrors('Invalid or expired verification code', 401, 'INVALID_OTP');
    }

    const deletedSessions = await this.redis.del(sessionKey);
    if (deletedSessions !== 1) {
      throw new AppErrors('Invalid or expired verification code', 401, 'INVALID_OTP');
    }
    await this.redis.del(attemptKey);

    const { hashedOtp: _hashedOtp, ...pendingRegistration } = session;
    return pendingRegistration;
  }
}
