import { z } from 'zod';

export const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Enter a valid identifier.');

export const isoDateTimeString = z
  .string()
  .trim()
  .min(1, 'Enter a date and time.')
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)), {
    message: 'Enter a valid ISO date-time.',
  })
  .transform((value) => new Date(value));
