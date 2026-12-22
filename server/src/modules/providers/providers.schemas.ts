import { z } from 'zod';
import { isValidTimezone } from '../../services/time.service';
import { isoDateTimeString, objectIdString } from '../../utils/validation';

export const availabilityWindowSchema = z
  .object({
    dayOfWeek: z.coerce
      .number()
      .int('Choose a valid day.')
      .min(0, 'Choose a valid day.')
      .max(6, 'Choose a valid day.'),
    startMinute: z.coerce
      .number()
      .int('Start time must be a whole minute.')
      .min(0, 'Start time is out of range.')
      .max(1439, 'Start time is out of range.'),
    endMinute: z.coerce
      .number()
      .int('End time must be a whole minute.')
      .min(1, 'End time is out of range.')
      .max(1440, 'End time is out of range.'),
  })
  .strict()
  .refine((window) => window.endMinute > window.startMinute, {
    message: 'End time must be after start time.',
    path: ['endMinute'],
  });

export const weeklyAvailabilitySchema = z
  .array(availabilityWindowSchema)
  .max(28, 'A weekly schedule can contain at most 28 windows.')
  .superRefine((windows, ctx) => {
    for (let i = 0; i < windows.length; i += 1) {
      for (let j = i + 1; j < windows.length; j += 1) {
        const a = windows[i];
        const b = windows[j];
        if (!a || !b || a.dayOfWeek !== b.dayOfWeek) continue;

        if (a.startMinute < b.endMinute && b.startMinute < a.endMinute) {
          ctx.addIssue({
            code: 'custom',
            path: [j, 'startMinute'],
            message: 'Availability windows on the same day cannot overlap.',
          });
        }
      }
    }
  });

export const updateProfileSchema = z
  .object({
    specialty: z
      .string()
      .trim()
      .min(2, 'Use at least 2 characters.')
      .max(80, 'Use 80 characters or fewer.'),
    bio: z.string().trim().max(600, 'Use 600 characters or fewer.'),
    timezone: z
      .string()
      .trim()
      .min(1, 'Choose a timezone.')
      .refine(isValidTimezone, { message: 'Choose a valid IANA timezone.' }),
    slotDurationMinutes: z.coerce
      .number()
      .int('Choose a whole number of minutes.')
      .min(5, 'Appointments must be at least 5 minutes.')
      .max(240, 'Appointments can be at most 240 minutes.'),
    bufferMinutes: z.coerce
      .number()
      .int('Choose a whole number of minutes.')
      .min(0, 'Buffer cannot be negative.')
      .max(120, 'Buffer can be at most 120 minutes.'),
    minNoticeMinutes: z.coerce
      .number()
      .int('Choose a whole number of minutes.')
      .min(0, 'Minimum notice cannot be negative.')
      .max(10080, 'Minimum notice can be at most 7 days.'),
  })
  .strict();

export const updateAvailabilitySchema = z
  .object({
    weeklyAvailability: weeklyAvailabilitySchema,
  })
  .strict();

export const providerIdParamSchema = z.object({ id: objectIdString });

export const listProvidersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const slotsQuerySchema = z.object({
  from: isoDateTimeString.optional(),
  to: isoDateTimeString.optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;
export type AvailabilityWindowInput = z.infer<typeof availabilityWindowSchema>;
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;
