import { createServer } from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { startLifecycleScheduler } from './jobs/scheduler';

async function main(): Promise<void> {
  await connectDatabase();

  const app = createApp();
  const server = createServer(app);
  const scheduler = startLifecycleScheduler();

  server.listen(env.PORT, () => {
    logger.info(`ZeroClash is listening on http://localhost:${env.PORT}`);
    if (!env.SMTP_HOST) {
      logger.warn('SMTP_HOST is not configured; emails will be rendered to logs only.');
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received; shutting down`);

    scheduler?.stop();
    server.close(() => {
      void disconnectDatabase()
        .catch((error: unknown) => logger.error('Error while closing MongoDB', error))
        .finally(() => process.exit(0));
    });
    server.closeIdleConnections();

    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.error('Failed to start ZeroClash', error);
  process.exit(1);
});
