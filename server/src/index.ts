import { getConfig } from './kernel/config.js';
import { logger } from './kernel/logger.js';
import { closeDb } from './kernel/db.js';
import { createApp } from './app.js';

const config = getConfig();
const app = createApp();

const server = app.listen(config.PORT, () => {
  logger.info('DARB API server listening', { port: config.PORT, env: config.NODE_ENV });
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`Port ${config.PORT} is already in use. Stop the existing process on port ${config.PORT} and retry.`, {
      port: config.PORT,
    });
    process.exit(1);
  }
  throw err;
});

async function shutdown(signal: string): Promise<void> {
  logger.info('Shutting down gracefully', { signal });
  server.closeAllConnections?.();
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
