import { z } from 'zod';
import { isoDateTimeString, objectIdString } from '../../utils/validation';

export const createBookingSchema = z
  .object({
    providerId: objectIdString,
    startsAt: isoDateTimeString,
  })
  .strict();

export const rescheduleBookingSchema = z
  .object({
    startsAt: isoDateTimeString,
  })
  .strict();

export const cancelBookingSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(300, 'Keep the reason to 300 characters or fewer.')
      .optional(),
  })
  .strict();

export const bookingIdParamSchema = z.object({ id: objectIdString });

export const listBookingsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past', 'cancelled', 'all']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
