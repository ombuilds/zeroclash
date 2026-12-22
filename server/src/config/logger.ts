import { env } from './env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const weights: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function write(level: Exclude<LogLevel, 'silent'>, message: string, meta?: unknown) {
  if (weights[level] < weights[env.logLevel as LogLevel]) return;

  const prefix = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}`;
  const output = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;

  if (meta === undefined) {
    output(prefix);
  } else {
    output(prefix, meta);
  }
}

export const logger = {
  debug: (message: string, meta?: unknown) => write('debug', message, meta),
  info: (message: string, meta?: unknown) => write('info', message, meta),
  warn: (message: string, meta?: unknown) => write('warn', message, meta),
  error: (message: string, meta?: unknown) => write('error', message, meta),
};
