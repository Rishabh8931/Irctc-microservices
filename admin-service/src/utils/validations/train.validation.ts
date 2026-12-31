import { z } from 'zod';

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

// Partial update validation for train edits (requires at least one field).
export const updateTrainSchema = z
  .object({
    trainName: z.string().trim().min(2, 'Train name must be at least 2 characters').optional(),
    coachName: z.string().trim().min(1, 'Coach name is required').optional(),
  })
  .refine((data) => data.trainName !== undefined || data.coachName !== undefined, {
    message: 'At least one train field (trainName or coachName) is required',
  });

export type CreateTrainSchemaInput = z.infer<typeof createTrainSchema>;
export type UpdateTrainSchemaInput = z.infer<typeof updateTrainSchema>;

