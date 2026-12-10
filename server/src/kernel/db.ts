import knex, { type Knex } from 'knex';
import { getConfig } from './config.js';

let dbInstance: Knex | null = null;

export function createKnexConfig(): Knex.Config {
  const cfg = getConfig();
  return {
    client: 'mysql2',
    connection: {
      host: cfg.DB_HOST,
      port: cfg.DB_PORT,
      user: cfg.DB_USER,
      password: cfg.DB_PASSWORD,
      database: cfg.DB_NAME,
      timezone: '+02:00',
      dateStrings: true,
      decimalNumbers: true,
      ...(cfg.NODE_ENV !== 'production' ? { allowPublicKeyRetrieval: true } : {}),
    } as Knex.MySql2ConnectionConfig,
    pool: {
      min: 0,
      max: cfg.DB_POOL_MAX,
      acquireTimeoutMillis: 10000,
    },
  };
}

export function getDb(): Knex {
  if (!dbInstance) {
    dbInstance = knex(createKnexConfig());
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.destroy();
    dbInstance = null;
  }
}
