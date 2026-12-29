import { z } from 'zod';
import { BadRequestError } from '../errors.ts';

// 24-hour "HH:mm" time string validator matching HTML <input type="time"> used in RouteManager.
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
// ISO calendar date "YYYY-MM-DD" validator matching HTML <input type="date"> used in ScheduleManager.
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Common :id route param validation (e.g. GET /admins/trains/train/:id).
export const uuidParamSchema = z.object({
  id: z.uuid('Invalid UUID identifier'),
});

// Station list query validation matching GET /admins/stations/station?page=1&limit=20&search=...
export const stationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
});

// Station create validation: trims strings and normalizes station code to uppercase.
export const createStationSchema = z.object({
  name: z.string().trim().min(2, 'Station name must be at least 2 characters'),
  code: z
    .string()
    .trim()
    .min(1, 'Station code is required')
    .max(10, 'Station code must be at most 10 characters')
    .transform((value) => value.toUpperCase()),
  city: z.string().trim().min(2, 'City is required'),
  state: z.string().trim().min(2, 'State must be at least 2 characters').optional(),
});

// Partial update validation for station edits (requires at least one field).
export const updateStationSchema = createStationSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one station field is required to update',
  });

export const seatTypeSchema = z.enum([
  'LOWER',
  'MIDDLE',
  'UPPER',
  'SIDE_LOWER',
  'SIDE_UPPER',
]);

// Single seat entry inside Train creation payload.
export const seatInputSchema = z.object({
  seatNumber: z.coerce.number().int().positive('Seat number must be a positive integer'),
  seatType: seatTypeSchema,
  price: z.coerce.number().nonnegative('Seat price cannot be negative'),
  isActive: z.boolean().optional(),
});

// Train + seats creation payload matching TrainManager.jsx; rejects duplicate seatNumbers inside one train.
export const createTrainSchema = z
  .object({
    trainName: z.string().trim().min(2, 'Train name must be at least 2 characters'),
    trainNumber: z
      .string()
      .trim()
      .min(2, 'Train number must be at least 2 characters')
      .max(20, 'Train number must be at most 20 characters'),
    coachName: z.string().trim().min(1, 'Coach name is required').default('AC'),
    seats: z.array(seatInputSchema).min(1, 'At least one seat is required'),
  })
  .refine(
    ({ seats }) => new Set(seats.map((seat) => seat.seatNumber)).size === seats.length,
    {
      message: 'Duplicate seat numbers are not allowed on the same train',
      path: ['seats'],
    },
  );

export const updateTrainSchema = z
  .object({
    trainName: z.string().trim().min(2, 'Train name must be at least 2 characters').optional(),
    coachName: z.string().trim().min(1, 'Coach name is required').optional(),
  })
  .refine((data) => data.trainName !== undefined || data.coachName !== undefined, {
    message: 'At least one train field (trainName or coachName) is required',
  });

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

export const scheduleStatusSchema = z.enum(['ACTIVE', 'CANCELLED', 'DELAYED']);

// Schedule creation payload matching ScheduleManager.jsx (`YYYY-MM-DD` -> UTC Date for @db.Date column).
export const createScheduleSchema = z.object({
  trainId: z.uuid('Invalid trainId'),
  departureDate: z
    .string()
    .regex(DATE_YYYY_MM_DD_REGEX, 'departureDate must be in YYYY-MM-DD format')
    .transform((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        throw new Error('Invalid calendar date');
      }
      return date;
    }),
  status: scheduleStatusSchema.optional(),
});

// Optional filters for GET /admins/schedules/schedule.
export const scheduleQuerySchema = z.object({
  trainId: z.uuid('Invalid trainId').optional(),
  status: scheduleStatusSchema.optional(),
  departureDate: z
    .string()
    .regex(DATE_YYYY_MM_DD_REGEX, 'departureDate must be in YYYY-MM-DD format')
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .optional(),
});

export type StationQueryInput = z.infer<typeof stationQuerySchema>;
export type CreateStationSchemaInput = z.infer<typeof createStationSchema>;
export type UpdateStationSchemaInput = z.infer<typeof updateStationSchema>;
export type CreateTrainSchemaInput = z.infer<typeof createTrainSchema>;
export type UpdateTrainSchemaInput = z.infer<typeof updateTrainSchema>;
export type CreateRouteSchemaInput = z.infer<typeof createRouteSchema>;
export type CreateScheduleSchemaInput = z.infer<typeof createScheduleSchema>;
export type ScheduleQueryInput = z.infer<typeof scheduleQuerySchema>;

// Shared Zod validation helper: validation fail hone par generic ZodError ke bajay clear message ke sath
// custom `BadRequestError` (400) throw karta hai taaki sabhi controllers me safeParse duplicate na ho.
export function parseOrThrowBadRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(', ');
    throw new BadRequestError(message || 'Invalid request payload', 'BAD_REQUEST', {
      cause: result.error,
    });
  }

  return result.data;
}

