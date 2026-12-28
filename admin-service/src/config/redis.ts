import type { RedisClientOptions } from 'redis';
import { BaseRedisService } from '../../../shared/dist/cache/redis.js';
import { config } from './config.ts';
import logger from './logger.ts';

// Shared BaseRedisService ko extend karke Singleton Redis client banaya gaya hai:
// reconnect backoff, error logging, get/set/del aur connect/disconnect sab shared class se mil jata hai.
export class RedisService extends BaseRedisService {
  private static instance: RedisService | undefined;

  // Private constructor taaki poore process me ek se zyada Redis connections na khulein
  private constructor(options: RedisClientOptions = {}) {
    super(config.redis, logger, options);
  }

  // Hamesha wahi single RedisService instance return karta hai
  static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService();
    }

    return RedisService.instance;
  }
}

// Direct use ke liye shared singleton export
export const redisService = RedisService.getInstance();
