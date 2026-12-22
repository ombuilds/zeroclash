import { z } from 'zod';

const emailString = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter your email address.')
  .max(254, 'Use 254 characters or fewer.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.');

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Use at least 2 characters.')
      .max(80, 'Use 80 characters or fewer.'),
    email: emailString,
    password: z
      .string()
      .min(8, 'Use at least 8 characters.')
      .max(72, 'Use 72 characters or fewer.'),
    role: z.enum(['customer', 'provider'], {
      message: 'Choose whether you are booking or offering appointments.',
    }),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailString,
    password: z.string().min(1, 'Enter your password.').max(200, 'Password is too long.'),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
