import { createServer } from 'node:http';
import { createApp } from './app.js';
import { getDb, resetDb, seedIfEmpty } from './db/index.js';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { expireLapsedSubscriptions } from './services/subscriptionService.js';
import { runDueJobs } from './services/jobService.js';

const db = getDb();
seedIfEmpty(db);
expireLapsedSubscriptions(db);

const app = createApp(db);
const server = createServer(app);

const sweeper = setInterval(() => {
  try {
    expireLapsedSubscriptions(db);
    void runDueJobs(db, 5).catch((error) => logger.error('Worker tick failed', { error: (error as Error).message }));
  } catch (error) {
    logger.error('Background tick failed', { error: (error as Error).message });
  }
}, 15000);
sweeper.unref();

server.listen(config.port, () => {
  logger.info('StreamSphere API listening', { port: config.port, env: config.env });
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Graceful shutdown started', { signal });
  clearInterval(sweeper);
  server.close(() => {
    try {
      db.close();
      resetDb();
    } catch {
      /* already closed */
    }
    logger.info('Shutdown complete');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', { reason: String(reason) }));
