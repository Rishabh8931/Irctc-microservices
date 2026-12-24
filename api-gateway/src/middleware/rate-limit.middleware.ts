import rateLimit, { type IncrementResponse, type Store } from 'express-rate-limit';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';
import { redisService } from '../config/redis.ts';

// Custom express-rate-limit store using Redis counters (rl:gw:<ip>) with automatic in-memory fallback.
class RedisBackedRateLimitStore implements Store {
  private windowMs = config.apiRateLimit.windowMs;
  private readonly fallbackHits = new Map<string, { totalHits: number; resetTime: number }>();

  init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs;
  }

  // Increments request count for the current window in Redis (or memory if Redis is disconnected).
  async increment(key: string): Promise<IncrementResponse> {
    const client = redisService.getClient();
    if (client.isReady) {
      try {
        const redisKey = `rl:gw:${key}`;
        const totalHits = await client.incr(redisKey);
        let ttlMs = await client.pTTL(redisKey);

        // Set window expiry when the counter is first created (or if a key lacks a TTL).
        if (totalHits === 1 || ttlMs < 0) {
          await client.pExpire(redisKey, this.windowMs);
          ttlMs = this.windowMs;
        }

        return {
          totalHits,
          resetTime: new Date(Date.now() + ttlMs),
        };
      } catch (error) {
        logger.warn('Redis rate-limit increment failed; falling back to memory store', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // In-memory fallback window tracking when Redis is unavailable.
    const now = Date.now();
    const existing = this.fallbackHits.get(key);
    if (!existing || existing.resetTime <= now) {
      const resetTime = now + this.windowMs;
      this.fallbackHits.set(key, { totalHits: 1, resetTime });
      return { totalHits: 1, resetTime: new Date(resetTime) };
    }

    existing.totalHits += 1;
    return { totalHits: existing.totalHits, resetTime: new Date(existing.resetTime) };
  }

  async decrement(key: string): Promise<void> {
    const client = redisService.getClient();
    if (client.isReady) {
      try {
        await client.decr(`rl:gw:${key}`);
        return;
      } catch (error) {
        // Ignore Redis decrement failures; key expires with window TTL.
        logger.debug('Redis rate-limit decrement failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const existing = this.fallbackHits.get(key);
    if (existing && existing.totalHits > 0) {
      existing.totalHits -= 1;
    }
  }

  async resetKey(key: string): Promise<void> {
    const client = redisService.getClient();
    if (client.isReady) {
      await client.del(`rl:gw:${key}`).catch(() => undefined);
    }
    this.fallbackHits.delete(key);
  }
}

  // Global gateway rate limiter returning standardized 429 ApiResponse JSON when limit is exceeded.
export const apiLimiter = rateLimit({
  windowMs: config.apiRateLimit.windowMs,
  limit: config.apiRateLimit.maxRequests,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: new RedisBackedRateLimitStore(),
  handler: (req, res) => {
    logger.warn('Gateway rate limit exceeded', {
      ip: req.ip,
      method: req.method,
      path: req.originalUrl,
      limit: config.apiRateLimit.maxRequests,
      windowMs: config.apiRateLimit.windowMs,
    });
    res.status(429).json(
      ApiResponse.fail('Too many requests, please try again later', 'RATE_LIMIT_EXCEEDED'),
    );
  },
});

