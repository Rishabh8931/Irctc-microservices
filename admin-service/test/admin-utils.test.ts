import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPaginationMeta, parsePagination } from '../src/utils/pagination.ts';
import { createRouteSchema } from '../src/utils/validations/route.validation.ts';
import { createScheduleSchema } from '../src/utils/validations/schedule.validation.ts';
import { createStationSchema } from '../src/utils/validations/station.validation.ts';
import { createTrainSchema } from '../src/utils/validations/train.validation.ts';

test('parsePagination clamps limits and computes skip offset', () => {
  assert.deepEqual(parsePagination('2', '15'), { page: 2, limit: 15, skip: 15 });
  assert.deepEqual(parsePagination('-1', '500'), { page: 1, limit: 100, skip: 0 });
  assert.deepEqual(buildPaginationMeta(2, 20, 45), {
    page: 2,
    pageSize: 20,
    totalItems: 45,
    totalPages: 3,
  });
});

test('createStationSchema normalizes code to uppercase and trims fields', () => {
  const parsed = createStationSchema.parse({
    name: '  New Delhi  ',
    code: ' ndls ',
    city: ' New Delhi ',
    state: ' Delhi ',
  });

  assert.deepEqual(parsed, {
    name: 'New Delhi',
    code: 'NDLS',
    city: 'New Delhi',
    state: 'Delhi',
  });
});

test('createTrainSchema rejects duplicate seat numbers on the same train', () => {
  assert.throws(
    () =>
      createTrainSchema.parse({
        trainName: 'Rajdhani Express',
        trainNumber: '12301',
        coachName: 'AC',
        seats: [
          { seatNumber: 1, seatType: 'LOWER', price: 1500 },
          { seatNumber: 1, seatType: 'UPPER', price: 1400 },
        ],
      }),
    /Duplicate seat numbers/,
  );
});

test('createRouteSchema accepts nullable origin arrival / destination departure and rejects duplicates', () => {
  const trainId = '11111111-1111-4111-8111-111111111111';
  const stationA = '22222222-2222-4222-8222-222222222222';
  const stationB = '33333333-3333-4333-8333-333333333333';

  const parsed = createRouteSchema.parse({
    trainId,
    stations: [
      {
        stationId: stationA,
        sequenceNumber: 1,
        arrivalTime: null,
        departureTime: '06:00',
        distanceFromOrigin: 0,
      },
      {
        stationId: stationB,
        sequenceNumber: 2,
        arrivalTime: '14:30',
        departureTime: null,
        dayOffset: 0,
        distanceFromOrigin: 510,
      },
    ],
  });

  assert.equal(parsed.stations.length, 2);

  assert.throws(
    () =>
      createRouteSchema.parse({
        trainId,
        stations: [
          {
            stationId: stationA,
            sequenceNumber: 1,
            arrivalTime: null,
            departureTime: '06:00',
          },
          {
            stationId: stationB,
            sequenceNumber: 1,
            arrivalTime: '14:30',
            departureTime: null,
          },
        ],
      }),
    /Duplicate sequence numbers/,
  );
});

test('createScheduleSchema parses YYYY-MM-DD into UTC date', () => {
  const parsed = createScheduleSchema.parse({
    trainId: '11111111-1111-4111-8111-111111111111',
    departureDate: '2026-12-31',
  });

  assert.equal(parsed.departureDate.toISOString(), '2026-12-31T00:00:00.000Z');
});

