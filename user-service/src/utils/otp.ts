import crypto from 'node:crypto';
import { redisService } from '../config/redis.ts';
import type { PendingRegistrationMetadata } from '../types/auth.ts';
import { TooManyRequestsError } from './errors.ts';

export interface OtpRedisStore {
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
  set(
    key: string,
    value: string,
    options: { EX: number },
  ): Promise<unknown>;
}

const INCREMENT_RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return count
`;

const OTP_RATE_LIMIT = 5;
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const OTP_TTL_SECONDS = 5 * 60;
const MIN_HMAC_SECRET_LENGTH = 32;

export class OtpGenerator {
  private readonly length = 6;
  private readonly redis: OtpRedisStore;
  private readonly hmacSecret: string;

  constructor(
    redis: OtpRedisStore = redisService.getClient(),
    hmacSecret = process.env.HMAC_SECRET,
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
      arguments: [String(RATE_LIMIT_WINDOW_SECONDS)],
    });

    if (typeof countResult !== 'number' || !Number.isSafeInteger(countResult)) {
      throw new TypeError('Redis returned an invalid OTP request count');
    }

    if (countResult > OTP_RATE_LIMIT) {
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
      { EX: OTP_TTL_SECONDS },
    );

    return { otp, otpSessionId };
  }
}
