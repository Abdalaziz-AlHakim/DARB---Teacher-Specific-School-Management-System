import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { resetConfigCache } from '../kernel/config.js';
import { getDb, closeDb } from '../kernel/db.js';
import { down } from '../db/migrations/20260101000001_initial_schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

// Force isolated test DB before any connection is created
process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'darb_test';
resetConfigCache();

// Troubleshooting Playbook #10: Hard startup guard refusing to run tests on non-test DB
export function assertTestDatabase(): void {
  if (!process.env.DB_NAME?.endsWith('_test')) {
    throw new Error(`Refusing to run tests on non-test DB: ${process.env.DB_NAME}`);
  }
}

export async function resetAndMigrateTestDb(): Promise<void> {
  assertTestDatabase();
  const db = getDb();
  const migrationsDir = path.resolve(__dirname, '../db/migrations');
  const migrationConfig = {
    directory: migrationsDir,
    extension: 'ts',
    loadExtensions: ['.ts'],
  };

  await db.migrate.rollback(migrationConfig, true);
  await down(db);
  await db.migrate.latest(migrationConfig);
}

export async function runSeedOnTestDb(): Promise<void> {
  assertTestDatabase();
  // Dynamically execute seed logic via child_process with DB_NAME=darb_test
  const { execFileSync } = await import('node:child_process');
  const serverRoot = path.resolve(__dirname, '../..');
  execFileSync(process.execPath, ['--import', 'tsx', 'src/db/seed.ts'], {
    cwd: serverRoot,
    env: { ...process.env, DB_NAME: 'darb_test', NODE_ENV: 'test' },
    stdio: 'pipe',
  });
}

export async function teardownTestDb(): Promise<void> {
  await closeDb();
}
