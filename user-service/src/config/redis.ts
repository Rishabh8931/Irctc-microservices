import type { RedisClientOptions } from 'redis';
import { BaseRedisService } from '../../../shared/dist/cache/redis.js';
import { config } from './config.ts';
import logger from './logger.ts';

const ROTATE_TOKEN_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0
`;

export class RedisService extends BaseRedisService {
  private static instance: RedisService | undefined;

  private constructor(options: RedisClientOptions = {}) {
    super(config.redis, logger, options);
  }

  static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService();
    }

    return RedisService.instance;
  }

  async storeTokens(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<void> {
    if (!key || !value || !ttlSeconds) {
      throw new TypeError('key, value, and ttlSeconds are required');
    }

    await this.client.set(key, value, { EX: ttlSeconds });
  }

  async rotateStoredToken(
    key: string,
    currentTokenId: string,
    nextTokenId: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    if (!key || !currentTokenId || !nextTokenId || ttlSeconds <= 0) {
      throw new TypeError('Token key, IDs, and a positive TTL are required');
    }

    const result = await this.client.eval(ROTATE_TOKEN_SCRIPT, {
      keys: [key],
      arguments: [currentTokenId, nextTokenId, String(ttlSeconds)],
    });

    return result === 1;
  }
}

export const redisService = RedisService.getInstance();
