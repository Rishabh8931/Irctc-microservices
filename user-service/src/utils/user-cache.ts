import { isUserRole } from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';
import type { RedisService } from '../config/redis.ts';
import type { User } from '../generated/prisma/client.ts';
import type { VerifiedUser } from '../types/auth.ts';

export const USER_CACHE_KEY_PREFIX = 'user:';

export type ProfileCacheRedis = Pick<RedisService, 'get' | 'set' | 'del'>;

/** Projects a Prisma User record onto the public VerifiedUser shape without sensitive fields. */
export function toVerifiedUser(
  user: Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'emailVerified' | 'role' | 'createdAt'>,
): VerifiedUser {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role,
    createdAt: user.createdAt,
  };
}

/** Parses and validates a cached JSON profile, restoring createdAt as a Date instance. */
export function parseCachedProfile(raw: string): VerifiedUser | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const createdAt =
      typeof record.createdAt === 'string' || record.createdAt instanceof Date
        ? new Date(record.createdAt)
        : null;

    if (
      typeof record.id !== 'string' ||
      typeof record.firstName !== 'string' ||
      typeof record.lastName !== 'string' ||
      typeof record.email !== 'string' ||
      record.emailVerified !== true ||
      !isUserRole(record.role) ||
      !createdAt ||
      Number.isNaN(createdAt.getTime())
    ) {
      return null;
    }

    return {
      id: record.id,
      firstName: record.firstName,
      lastName: record.lastName,
      email: record.email,
      emailVerified: record.emailVerified,
      role: record.role,
      createdAt,
    };
  } catch {
    return null;
  }
}

/** Best-effort write of a verified user profile into Redis with configured TTL. */
export async function cacheUserProfile(
  redis: Pick<ProfileCacheRedis, 'set'>,
  profile: VerifiedUser,
): Promise<void> {
  try {
    await redis.set(
      `${USER_CACHE_KEY_PREFIX}${profile.id}`,
      JSON.stringify(profile),
      config.authTokens.redisUserTtl,
    );
  } catch (error) {
    logger.warn('Failed to cache user profile in Redis', {
      userId: profile.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Best-effort read of a verified user profile from Redis; returns null on miss or error. */
export async function readCachedUserProfile(
  redis: Pick<ProfileCacheRedis, 'get'>,
  userId: string,
): Promise<VerifiedUser | null> {
  try {
    const cachedRaw = await redis.get(`${USER_CACHE_KEY_PREFIX}${userId}`);
    if (!cachedRaw) {
      return null;
    }

    const cachedProfile = parseCachedProfile(cachedRaw);
    return cachedProfile && cachedProfile.id === userId ? cachedProfile : null;
  } catch (error) {
    logger.warn('Failed to read cached user profile from Redis; falling back to DB', {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Best-effort deletion of cached profile (and optional device refresh token) in Redis. */
export async function invalidateCachedUser(
  redis: Pick<ProfileCacheRedis, 'del'>,
  userId: string,
  deviceId?: string,
): Promise<void> {
  const keys = [`${USER_CACHE_KEY_PREFIX}${userId}`];
  if (deviceId) {
    keys.push(`refresh:${userId}:${deviceId}`);
  }

  for (const key of keys) {
    try {
      await redis.del(key);
    } catch (error) {
      logger.warn('Failed to invalidate Redis key for user', {
        userId,
        key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

