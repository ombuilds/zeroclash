import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { runLifecycle } from './lifecycle.job';

export function startLifecycleScheduler(): ScheduledTask | null {
  if (!cron.validate(env.REMINDER_CRON)) {
    logger.error(`Invalid REMINDER_CRON expression: ${env.REMINDER_CRON}`);
    return null;
  }

  const task = cron.schedule(
    env.REMINDER_CRON,
    () => {
      void runLifecycle()
        .then((result) => {
          if (result.skipped) return;
          if (result.completed > 0 || result.remindersSent > 0 || result.remindersFailed > 0) {
            logger.info('Lifecycle job finished', result);
          }
        })
        .catch((error: unknown) => {
          logger.error('Lifecycle job failed', error);
        });
    },
    { timezone: 'UTC' },
  );

  logger.info(`Lifecycle job scheduled (${env.REMINDER_CRON}, UTC)`);
  return task;
}
