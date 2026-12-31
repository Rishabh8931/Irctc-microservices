import { z } from 'zod';

// 24-hour "HH:mm" time string validator matching HTML <input type="time"> used in RouteManager.
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Single stop inside Route creation payload (null arrival/departure allowed for origin/destination).
export const routeStopSchema = z
  .object({
    stationId: z.uuid('Invalid stationId'),
    sequenceNumber: z.coerce.number().int().positive('Sequence number must be positive'),
    arrivalTime: z
      .string()
      .regex(TIME_HH_MM_REGEX, 'Arrival time must be in HH:mm format')
      .nullable(),
    departureTime: z
      .string()
      .regex(TIME_HH_MM_REGEX, 'Departure time must be in HH:mm format')
      .nullable(),
    dayOffset: z.coerce.number().int().min(0).default(0),
    distanceFromOrigin: z.coerce.number().int().min(0).default(0),
  })
  .refine((stop) => stop.arrivalTime !== null || stop.departureTime !== null, {
    message: 'Each stop must specify at least an arrivalTime or departureTime',
  });

// Route creation payload matching RouteManager.jsx; validates at least 2 stops and no duplicate stations/sequences.
export const createRouteSchema = z
  .object({
    trainId: z.uuid('Invalid trainId'),
    stations: z
      .array(routeStopSchema)
      .min(2, 'A train route must have at least 2 stations'),
  })
  .refine(
    ({ stations }) =>
      new Set(stations.map((stop) => stop.stationId)).size === stations.length,
    {
      message: 'Duplicate stations are not allowed on the same route',
      path: ['stations'],
    },
  )
  .refine(
    ({ stations }) =>
      new Set(stations.map((stop) => stop.sequenceNumber)).size === stations.length,
    {
      message: 'Duplicate sequence numbers are not allowed on the same route',
      path: ['stations'],
    },
  );

export type CreateRouteSchemaInput = z.infer<typeof createRouteSchema>;

