import { z } from 'zod';
import { BadRequestError } from '../errors.ts';

// Common :id route param validation shared across station, train, route, and schedule controllers.
export const uuidParamSchema = z.object({
  id: z.uuid('Invalid UUID identifier'),
});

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
