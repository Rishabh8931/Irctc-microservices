import { z } from 'zod';

// ISO calendar date "YYYY-MM-DD" validator matching HTML <input type="date"> used in ScheduleManager.
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

export type CreateScheduleSchemaInput = z.infer<typeof createScheduleSchema>;
export type ScheduleQueryInput = z.infer<typeof scheduleQuerySchema>;

