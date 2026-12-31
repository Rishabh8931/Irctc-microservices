import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';
import { StationController } from '../src/controllers/station.controller.ts';
import type { Station } from '../src/generated/prisma/client.ts';
import errorHandler from '../src/middleware/error-handler.middleware.ts';
import { requireAdminRole, requireUserContext } from '../src/middleware/context.middleware.ts';
import { StationService } from '../src/services/station.service.ts';
import { ConflictError, NotFoundError } from '../src/utils/errors.ts';

const SAMPLE_ID = '11111111-1111-4111-8111-111111111111';

function makeStation(overrides: Partial<Station> = {}): Station {
  return {
    id: SAMPLE_ID,
    name: 'New Delhi',
    code: 'NDLS',
    city: 'New Delhi',
    state: 'Delhi',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createTestStationService(overrides: {
  station?: Station | null;
  stations?: Station[];
  onCreate?: (data: { name: string; code: string; city: string; state?: string }) => Station;
  onFindById?: () => void;
  onRedisGet?: (key: string) => string | null;
  onRedisSet?: (key: string, value: string) => void;
  onRedisDel?: (key: string) => void;
  onPublishCreated?: (id: string) => void;
} = {}) {
  return new StationService({
    stationRepository: {
      async create(data) {
        if (overrides.onCreate) {
          return overrides.onCreate(data);
        }
        return makeStation({ ...data, state: data.state ?? null });
      },
      async findById(id) {
        overrides.onFindById?.();
        if (overrides.station === null) return null;
        return overrides.station && overrides.station.id === id ? overrides.station : null;
      },
      async findMany(params) {
        const list = overrides.stations ?? [makeStation()];
        const filtered = params.search
          ? list.filter((s) =>
              s.name.toLowerCase().includes(params.search!.toLowerCase()) ||
              s.code.toLowerCase().includes(params.search!.toLowerCase()),
            )
          : list;
        return {
          items: filtered.slice(params.skip, params.skip + params.limit),
          totalItems: filtered.length,
        };
      },
      async update(id, data) {
        if (!overrides.station || overrides.station.id !== id) return null;
        return { ...overrides.station, ...data, updatedAt: new Date() };
      },
      async deleteById(id) {
        return Boolean(overrides.station && overrides.station.id === id);
      },
    },
    redis: {
      async get(key) {
        return overrides.onRedisGet ? overrides.onRedisGet(key) : null;
      },
      async set(key, value) {
        overrides.onRedisSet?.(key, value);
      },
      async del(key) {
        overrides.onRedisDel?.(key);
        return 1;
      },
    },
    adminProducer: {
      async publishStationCreated(payload) {
        overrides.onPublishCreated?.(payload.id);
        return [];
      },
      async publishStationUpdated() {
        return [];
      },
    },
  });
}

test('StationService caches on create, hits Redis on getStationById, and handles 404/delete', async () => {
  const redisStore = new Map<string, string>();
  let publishedId: string | undefined;
  let dbReads = 0;

  const service = createTestStationService({
    station: makeStation(),
    stations: [],
    onRedisSet: (key, value) => {
      redisStore.set(key, value);
    },
    onRedisGet: (key) => redisStore.get(key) ?? null,
    onRedisDel: (key) => {
      redisStore.delete(key);
    },
    onFindById: () => {
      dbReads += 1;
    },
    onPublishCreated: (id) => {
      publishedId = id;
    },
  });

  const created = await service.createStation({
    name: 'New Delhi',
    code: ' ndls ',
    city: 'New Delhi',
    state: 'Delhi',
  });
  assert.equal(created.code, 'NDLS');
  assert.equal(publishedId, SAMPLE_ID);

  const updated = await service.updateStation(SAMPLE_ID, { code: ' dli ' });
  assert.equal(updated.code, 'DLI');

  // Should serve from Redis without hitting DB
  const fromCache = await service.getStationById(SAMPLE_ID);
  assert.equal(fromCache.name, 'New Delhi');
  assert.equal(dbReads, 0);

  await assert.rejects(
    service.getStationById('99999999-9999-4999-8999-999999999999'),
    (err: unknown) => err instanceof NotFoundError && err.code === 'STATION_NOT_FOUND',
  );
});

test('StationController handles create, paginated list, getById, update, delete, and validation/conflict errors', async () => {
  const existing = makeStation();
  const service = createTestStationService({
    station: existing,
    stations: [
      existing,
      makeStation({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Kanpur Central',
        code: 'CNB',
        city: 'Kanpur',
        state: 'Uttar Pradesh',
      }),
    ],
    onCreate: (data) => {
      if (data.code === 'NDLS') {
        throw new ConflictError('Station already exists', 'STATION_ALREADY_EXISTS');
      }
      return makeStation({
        id: '33333333-3333-4333-8333-333333333333',
        ...data,
        state: data.state ?? null,
      });
    },
  });
  const controller = new StationController(service);

  const app = express();
  app.use(express.json());
  app.use(requestContextMiddleware);
  app.use('/admins', requireUserContext, requireAdminRole);
  app.post('/admins/stations/station', controller.createStation);
  app.get('/admins/stations/station', controller.getStations);
  app.get('/admins/stations/station/:id', controller.getStationById);
  app.patch('/admins/stations/station/:id', controller.updateStation);
  app.delete('/admins/stations/station/:id', controller.deleteStation);
  app.use(errorHandler);

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP address');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Missing gateway user context -> 401
    const unauthRes = await fetch(`${baseUrl}/admins/stations/station`);
    assert.equal(unauthRes.status, 401);
    assert.equal((await unauthRes.json()).code, 'ACCESS_TOKEN_REQUIRED');

    // Non-ADMIN role -> 403 FORBIDDEN
    const forbiddenRes = await fetch(`${baseUrl}/admins/stations/station`, {
      headers: { 'x-user-id': 'user-1', 'x-user-role': 'USER' },
    });
    assert.equal(forbiddenRes.status, 403);
    assert.equal((await forbiddenRes.json()).code, 'FORBIDDEN');

    const adminHeaders = {
      'x-user-id': 'admin-1',
      'x-user-role': 'ADMIN',
    };

    // POST create -> 201 + uppercase code
    const createRes = await fetch(`${baseUrl}/admins/stations/station`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({
        name: 'Howrah Junction',
        code: 'hwh',
        city: 'Howrah',
        state: 'West Bengal',
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.data.code, 'HWH');

    // Duplicate -> 409
    const conflictRes = await fetch(`${baseUrl}/admins/stations/station`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({
        name: 'New Delhi',
        code: 'ndls',
        city: 'New Delhi',
      }),
    });
    assert.equal(conflictRes.status, 409);
    assert.equal((await conflictRes.json()).code, 'CONFLICT');

    // Invalid body -> 400 BadRequestError with readable validation message
    const invalidRes = await fetch(`${baseUrl}/admins/stations/station`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({ name: 'A' }),
    });
    assert.equal(invalidRes.status, 400);
    const invalidBody = await invalidRes.json();
    assert.equal(invalidBody.code, 'BAD_REQUEST');
    assert.match(invalidBody.message, /Station name must be at least 2 characters/);

    // GET list with search -> 200 with array data + pagination
    const listRes = await fetch(`${baseUrl}/admins/stations/station?page=1&limit=10&search=kanpur`, {
      headers: adminHeaders,
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.data.length, 1);
    assert.equal(listBody.data[0].code, 'CNB');
    assert.equal(listBody.pagination.totalItems, 1);

    // GET by id -> 200
    const getRes = await fetch(`${baseUrl}/admins/stations/station/${SAMPLE_ID}`, {
      headers: adminHeaders,
    });
    assert.equal(getRes.status, 200);
    assert.equal((await getRes.json()).data.code, 'NDLS');

    // PATCH update -> 200
    const patchRes = await fetch(`${baseUrl}/admins/stations/station/${SAMPLE_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({ city: 'Delhi NCR' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).data.city, 'Delhi NCR');

    // DELETE -> 200
    const deleteRes = await fetch(`${baseUrl}/admins/stations/station/${SAMPLE_ID}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(deleteRes.status, 200);
    assert.equal((await deleteRes.json()).success, true);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
