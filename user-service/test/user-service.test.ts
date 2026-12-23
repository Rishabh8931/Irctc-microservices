import assert from 'node:assert/strict';
import { test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { UnauthorizedError } from '../../shared/dist/http/errors.js';
import { createErrorHandler } from '../../shared/dist/http/middleware.js';
import { UserController } from '../src/controllers/user.controller.ts';
import type { User } from '../src/generated/prisma/client.ts';
import { createAuthMiddleware } from '../src/middleware/auth.middleware.ts';
import { UserService } from '../src/services/user.service.ts';
import type { UpdateProfileData } from '../src/utils/validations/user.validation.ts';
import { updateProfileSchema } from '../src/utils/validations/user.validation.ts';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    password: 'hashed-password',
    emailVerified: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  };
}

function createUserService(overrides: {
  user?: User | null;
  onFindById?: () => void;
  onUpdateProfile?: (id: string, data: UpdateProfileData) => User | null;
  onDeleteById?: (id: string) => boolean;
  onRedisGet?: (key: string) => string | null;
  onRedisSet?: (key: string, value: string, ttlSeconds?: number) => void;
  onRedisDel?: (key: string) => void;
}) {
  return new UserService({
    userRepository: {
      async findById() {
        overrides.onFindById?.();
        return overrides.user ?? null;
      },
      async updateProfile(id, data) {
        if (overrides.onUpdateProfile) {
          return overrides.onUpdateProfile(id, data);
        }
        return overrides.user ? { ...overrides.user, ...data } : null;
      },
      async deleteById(id) {
        if (overrides.onDeleteById) {
          return overrides.onDeleteById(id);
        }
        return Boolean(overrides.user);
      },
    },
    redis: {
      async get(key) {
        return overrides.onRedisGet ? overrides.onRedisGet(key) : null;
      },
      async set(key, value, ttlSeconds) {
        overrides.onRedisSet?.(key, value, ttlSeconds);
      },
      async del(key) {
        overrides.onRedisDel?.(key);
        return 1;
      },
    },
  });
}

test('getProfile returns cached profile from Redis without querying DB on cache hit', async () => {
  let dbLookups = 0;
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  const cachedPayload = JSON.stringify({
    id: 'user-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    emailVerified: true,
    createdAt: createdAt.toISOString(),
  });

  const userService = createUserService({
    onFindById: () => {
      dbLookups += 1;
    },
    onRedisGet: (key) => (key === 'user:user-1' ? cachedPayload : null),
  });

  const profile = await userService.getProfile('user-1');

  assert.equal(dbLookups, 0);
  assert.deepEqual(profile, {
    id: 'user-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    emailVerified: true,
    createdAt,
  });
});

test('getProfile queries DB and backfills Redis on cache miss', async () => {
  let dbLookups = 0;
  let cachedWrite: { key: string; value: string; ttlSeconds?: number } | undefined;

  const userService = createUserService({
    user: makeUser(),
    onFindById: () => {
      dbLookups += 1;
    },
    onRedisGet: () => null,
    onRedisSet: (key, value, ttlSeconds) => {
      cachedWrite = { key, value, ttlSeconds };
    },
  });

  const profile = await userService.getProfile('user-1');

  assert.equal(dbLookups, 1);
  assert.equal(profile.id, 'user-1');
  assert.equal('password' in profile, false);
  assert.equal(cachedWrite?.key, 'user:user-1');
  assert.equal(cachedWrite?.ttlSeconds, 86_400);
  assert.equal(JSON.parse(cachedWrite?.value ?? '{}').email, 'ada@example.com');
});

test('getProfile falls back to DB on corrupt cache and throws UnauthorizedError if missing', async () => {
  let dbLookups = 0;
  const userService = createUserService({
    user: null,
    onFindById: () => {
      dbLookups += 1;
    },
    onRedisGet: () => '{bad-json',
  });

  await assert.rejects(
    userService.getProfile('user-1'),
    (error: unknown) =>
      error instanceof UnauthorizedError && error.code === 'INVALID_ACCESS_TOKEN',
  );
  assert.equal(dbLookups, 1);
});

test('updateProfile updates DB and refreshes Redis profile cache', async () => {
  let cachedWrite: { key: string; value: string } | undefined;
  const existing = makeUser();

  const userService = createUserService({
    user: existing,
    onUpdateProfile: (_id, data) => ({
      ...existing,
      firstName: data.firstName ?? existing.firstName,
      lastName: data.lastName ?? existing.lastName,
    }),
    onRedisSet: (key, value) => {
      cachedWrite = { key, value };
    },
  });

  const updated = await userService.updateProfile('user-1', {
    firstName: 'Grace',
  });

  assert.equal(updated.firstName, 'Grace');
  assert.equal(updated.lastName, 'Lovelace');
  assert.equal(cachedWrite?.key, 'user:user-1');
  assert.equal(JSON.parse(cachedWrite?.value ?? '{}').firstName, 'Grace');
});

test('deleteProfile deletes user and invalidates profile and device refresh keys in Redis', async () => {
  const deletedKeys: string[] = [];

  const userService = createUserService({
    user: makeUser(),
    onRedisDel: (key) => {
      deletedKeys.push(key);
    },
  });

  await userService.deleteProfile('user-1', 'device-123');

  assert.deepEqual(deletedKeys, ['user:user-1', 'refresh:user-1:device-123']);
});

test('updateProfileSchema requires at least one non-empty field', () => {
  assert.throws(() => updateProfileSchema.parse({}));
  assert.throws(() => updateProfileSchema.parse({ firstName: '   ' }));
  assert.deepEqual(updateProfileSchema.parse({ firstName: '  Grace  ' }), {
    firstName: 'Grace',
  });
});

test('requireAuth middleware protects private /users/profile routes for cookie and Bearer tokens', async () => {
  let currentUser = makeUser();
  const userService = createUserService({
    user: currentUser,
    onUpdateProfile: (_id, data) => {
      currentUser = {
        ...currentUser,
        firstName: data.firstName ?? currentUser.firstName,
        lastName: data.lastName ?? currentUser.lastName,
      };
      return currentUser;
    },
  });
  const controller = new UserController(userService);
  const requireAuth = createAuthMiddleware({
    verifyAccessToken(token) {
      if (token === 'token-1') {
        return { userId: 'user-1', tokenType: 'access' };
      }
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    },
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/users', requireAuth);
  app.get('/users/profile', controller.getProfile);
  app.patch('/users/profile', controller.updateProfile);
  app.delete('/users/profile', controller.deleteProfile);
  app.use(createErrorHandler('production'));

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP address');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Missing token -> 401 ACCESS_TOKEN_REQUIRED
    const missingRes = await fetch(`${baseUrl}/users/profile`);
    assert.equal(missingRes.status, 401);
    assert.equal((await missingRes.json()).code, 'ACCESS_TOKEN_REQUIRED');

    // Invalid token -> 401 INVALID_ACCESS_TOKEN
    const invalidRes = await fetch(`${baseUrl}/users/profile`, {
      headers: { cookie: 'access_token=bad-token' },
    });
    assert.equal(invalidRes.status, 401);
    assert.equal((await invalidRes.json()).code, 'INVALID_ACCESS_TOKEN');

    // Cookie token -> 200 GET
    const getRes = await fetch(`${baseUrl}/users/profile`, {
      headers: { cookie: 'access_token=token-1' },
    });
    assert.equal(getRes.status, 200);
    assert.equal((await getRes.json()).data.email, 'ada@example.com');

    // Bearer token -> 200 PATCH
    const patchRes = await fetch(`${baseUrl}/users/profile`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer token-1',
      },
      body: JSON.stringify({ lastName: 'Hopper' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).data.lastName, 'Hopper');

    // DELETE -> 200 + cleared cookies
    const deleteRes = await fetch(`${baseUrl}/users/profile`, {
      method: 'DELETE',
      headers: { cookie: 'access_token=token-1' },
    });
    assert.equal(deleteRes.status, 200);
    const setCookies = deleteRes.headers.getSetCookie().join(';');
    assert.match(setCookies, /access_token=;/);
    assert.match(setCookies, /refresh_token=;/);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
