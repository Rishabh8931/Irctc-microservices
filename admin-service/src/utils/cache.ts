import logger from '../config/logger.ts';
import type { RedisService } from '../config/redis.ts';

// Centralized Redis key builders taaki admin-service caches me naming conflict na ho.
export const ADMIN_CACHE_KEYS = Object.freeze({
  stationById: (id: string) => `admin:station:${id}`,
  trainById: (id: string) => `admin:train:${id}`,
  trainsList: () => 'admin:trains:all',
  routeByTrainId: (trainId: string) => `admin:route:train:${trainId}`,
});

export const DEFAULT_ADMIN_CACHE_TTL_SECONDS = 300;

export type AdminCacheRedis = Pick<RedisService, 'get' | 'set' | 'del'>;

// Best-effort JSON read from Redis: agar cache miss, invalid JSON, ya Redis down ho toh crash ke bajay `null` deta hai
// taaki service seamlessly DB fallback kar sake.
export async function getCachedJson<T>(
  redis: Pick<AdminCacheRedis, 'get'>,
  key: string,
): Promise<T | null> {
  try {
    const raw = await redis.get(key);
    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as T;
  } catch (error) {
    logger.warn('Failed to read JSON cache from Redis; falling back to DB', {
      key,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

// Best-effort JSON write to Redis with TTL; cache write failure main request ko fail nahi karta.
export async function setCachedJson(
  redis: Pick<AdminCacheRedis, 'set'>,
  key: string,
  value: unknown,
  ttlSeconds = DEFAULT_ADMIN_CACHE_TTL_SECONDS,
): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(value), ttlSeconds);
  } catch (error) {
    logger.warn('Failed to write JSON cache to Redis', {
      key,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// Mutation (create/update/delete) ke baad stale cache keys safely delete karne ke liye helper.
export async function invalidateCacheKeys(
  redis: Pick<AdminCacheRedis, 'del'>,
  keys: readonly string[],
): Promise<void> {
  for (const key of keys) {
    try {
      await redis.del(key);
    } catch (error) {
      logger.warn('Failed to invalidate Redis cache key', {
        key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

