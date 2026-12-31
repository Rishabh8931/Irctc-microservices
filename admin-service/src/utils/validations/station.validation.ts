import { z } from 'zod';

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

export type StationQueryInput = z.infer<typeof stationQuerySchema>;
export type CreateStationSchemaInput = z.infer<typeof createStationSchema>;
export type UpdateStationSchemaInput = z.infer<typeof updateStationSchema>;

