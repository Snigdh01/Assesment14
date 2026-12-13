/**
 * Standalone media worker. In Docker this runs as its own service with CPU/memory
 * limits; locally `npm run worker` drains the same queue as the API.
 */
import { getDb, seedIfEmpty } from './db/index.js';
import { logger } from './lib/logger.js';
import { expireLapsedSubscriptions } from './services/subscriptionService.js';
import { runDueJobs } from './services/jobService.js';

const db = getDb();
seedIfEmpty(db);

let running = true;
async function tick(): Promise<void> {
  if (!running) return;
  try {
    expireLapsedSubscriptions(db);
    const processed = await runDueJobs(db, 5);
    if (processed) logger.info('Worker processed jobs', { processed });
  } catch (error) {
    logger.error('Worker tick failed', { error: (error as Error).message });
  }
}

const timer = setInterval(() => void tick(), 3000);
void tick();

function stop(signal: string): void {
  running = false;
  clearInterval(timer);
  logger.info('Worker stopping', { signal });
  db.close();
  process.exit(0);
}
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
