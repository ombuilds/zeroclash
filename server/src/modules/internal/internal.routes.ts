import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { env } from '../../config/env';
import { runLifecycle } from '../../jobs/lifecycle.job';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/httpError';

function secretsMatch(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  if (providedBuffer.length !== expectedBuffer.length) {
    // Perform a comparison anyway so both branches take similar time.
    timingSafeEqual(expectedBuffer, expectedBuffer);
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export const internalRouter = Router();

/**
 * Zero-cost alternative to a hosted cron service. Configure CRON_SECRET and
 * have any scheduler send it in the x-cron-secret header.
 */
internalRouter.post(
  '/lifecycle',
  asyncHandler(async (req, res) => {
    if (!env.CRON_SECRET) {
      throw new AppError(404, 'ROUTE_NOT_FOUND', 'No route matches this request.');
    }

    const provided = req.header('x-cron-secret') ?? '';
    if (!secretsMatch(provided, env.CRON_SECRET)) {
      throw new AppError(401, 'CRON_UNAUTHORIZED', 'A valid cron secret is required.');
    }

    const result = await runLifecycle();
    res.status(200).json({ ok: true, ...result });
  }),
);
