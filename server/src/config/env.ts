import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const DEV_JWT_SECRET = 'dev-only-secret-change-me-0123456789abcdef';

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalString = z.preprocess(emptyToUndefined, z.string().trim().optional());

const booleanFromEnv = (fallback: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
      if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return value;
  }, z.boolean());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().trim().min(1).default('mongodb://127.0.0.1:27017/zeroclash'),
    JWT_SECRET: z.string().min(32).default(DEV_JWT_SECRET),
    JWT_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
    COOKIE_NAME: z.string().trim().min(1).default('zc_session'),
    COOKIE_SECURE: booleanFromEnv(false),
    CORS_ORIGINS: z.string().trim().default('http://localhost:5173'),
    PUBLIC_APP_URL: z.preprocess(emptyToUndefined, z.url().default('http://localhost:5173')),
    SMTP_HOST: optionalString,
    SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).optional()),
    SMTP_SECURE: booleanFromEnv(false),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    EMAIL_FROM: z.string().trim().min(3).default('ZeroClash <no-reply@zeroclash.local>'),
    REMINDER_HOURS: z.coerce.number().min(1).max(168).default(24),
    REMINDER_CRON: z.string().trim().min(1).default('*/5 * * * *'),
    CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.JWT_SECRET === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be set to a private value in production.',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

const data = parsed.data;

export const env = {
  ...data,
  cookieSecure: data.COOKIE_SECURE || data.NODE_ENV === 'production',
  corsOrigins: data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  logLevel: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  isProduction: data.NODE_ENV === 'production',
  isTest: data.NODE_ENV === 'test',
};

export type Env = typeof env;
