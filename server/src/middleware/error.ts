import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AppError } from '../utils/httpError';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `No route matches ${req.method} ${req.originalUrl}.`));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  if (res.headersSent) return;

  if (error instanceof AppError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the highlighted fields and try again.',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted fields and try again.',
        details: Object.values(error.errors).map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    res.status(400).json({
      error: { code: 'INVALID_IDENTIFIER', message: 'The supplied identifier is not valid.' },
    });
    return;
  }

  const maybeError = error as {
    type?: string;
    status?: number;
    code?: number;
    keyPattern?: Record<string, unknown>;
  };

  if (maybeError?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
    });
    return;
  }

  if (maybeError?.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
    });
    return;
  }

  if (maybeError?.code === 11000) {
    const isSlotConflict =
      maybeError.keyPattern?.providerId !== undefined && maybeError.keyPattern?.startsAt !== undefined;

    if (isSlotConflict) {
      res.status(409).json({
        error: {
          code: 'SLOT_UNAVAILABLE',
          message: 'That time was just taken. Please choose another slot.',
        },
      });
      return;
    }

    res.status(409).json({
      error: { code: 'CONFLICT', message: 'That record already exists.' },
    });
    return;
  }

  logger.error(`Unhandled error on ${req.method} ${req.originalUrl}`, error);

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side. Please try again.',
    },
  });
};

export function logEnvironmentBanner(): void {
  if (env.isTest) return;
  logger.debug(`Running in ${env.NODE_ENV} mode`);
}
