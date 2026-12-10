import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, closeDb } from '../kernel/db.js';
import { logger } from '../kernel/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, './migrations');

async function main(): Promise<void> {
  const command = process.argv[2];
  const db = getDb();

  const migrationConfig = {
    directory: migrationsDir,
    extension: 'ts',
    loadExtensions: ['.ts'],
  };

  try {
    if (command === 'migrate:up') {
      const [batchNo, log] = await db.migrate.latest(migrationConfig);
      logger.info('Migrations applied', { batchNo, files: log });
    } else if (command === 'migrate:down') {
      const [batchNo, log] = await db.migrate.rollback(migrationConfig);
      logger.info('Migrations rolled back', { batchNo, files: log });
    } else if (command === 'reset') {
      await db.migrate.rollback(migrationConfig, true);
      // Also ensure no partial tables remain if an earlier migration failed mid-way
      const { down } = await import('./migrations/20260101000001_initial_schema.js');
      await down(db);
      const [batchNo, log] = await db.migrate.latest(migrationConfig);
      logger.info('Database reset and re-migrated', { batchNo, files: log });
    } else {
      console.error('Usage: tsx src/db/cli.ts <migrate:up|migrate:down|reset>');
      process.exitCode = 1;
    }
  } finally {
    await closeDb();
  }
}

main().catch((err) => {
  logger.error('Database CLI command failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
