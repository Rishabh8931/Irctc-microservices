import type { RedisClientOptions } from 'redis';
import { BaseRedisService } from '../../../shared/dist/cache/redis.js';
import { config } from './config.ts';
import logger from './logger.ts';

// Singleton Redis client extending BaseRedisService for gateway rate limiting & caching.
export class RedisService extends BaseRedisService {
  private static instance: RedisService | undefined;

  private constructor(options: RedisClientOptions = {}) {
    super(config.redis, logger, options);
  }

  // Returns the single shared RedisService instance across the process.
  static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService();
    }

    return RedisService.instance;
  }
}

export const redisService = RedisService.getInstance();

