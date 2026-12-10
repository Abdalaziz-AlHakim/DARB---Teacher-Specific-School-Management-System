import type { Knex } from 'knex';
import { getDb } from './db.js';
import { logger } from './logger.js';

export type Tx = Knex.Transaction;

/**
 * Executes a callback inside a single MySQL ACID transaction.
 * Automatically commits on resolve and rolls back on throw.
 */
export async function withTransaction<T>(
  fn: (tx: Tx) => Promise<T>,
  db: Knex = getDb(),
): Promise<T> {
  return db.transaction(async (tx) => fn(tx));
}

/**
 * Runs a potentially slow read query with cooperative cancellation (DD-16, FR38).
 * Tracks the MySQL CONNECTION_ID() on the acquired connection and executes
 * `KILL QUERY <threadId>` on a separate connection if the AbortSignal fires.
 */
export async function withCancellableQuery<T>(
  signal: AbortSignal | undefined,
  fn: (trxOrDb: Knex.Transaction) => Promise<T>,
  requestId?: string,
  db: Knex = getDb(),
): Promise<T> {
  if (!signal) {
    return db.transaction(async (trx) => fn(trx));
  }

  if (signal.aborted) {
    const err = new Error('Query aborted by client');
    err.name = 'AbortError';
    throw err;
  }

  return db.transaction(async (trx) => {
    const [rows] = await trx.raw('SELECT CONNECTION_ID() AS threadId');
    const threadId = Array.isArray(rows) && rows[0]?.threadId ? Number(rows[0].threadId) : null;

    const onAbort = () => {
      if (threadId !== null) {
        db.raw('KILL QUERY ?', [threadId]).catch((killErr) => {
          logger.debug('KILL QUERY ignored (query likely already finished)', {
            requestId,
            threadId,
            error: String(killErr),
          });
        });
      }
    };

    signal.addEventListener('abort', onAbort, { once: true });
    try {
      return await fn(trx);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  });
}
