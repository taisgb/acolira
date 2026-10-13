import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { migrationDirectory } from './database.js';

/**
 * Exercise an existing migration's real DOWN SQL against an isolated test database.
 * The surrounding transaction is ALWAYS rolled back, including when the guard is
 * accidentally relaxed. Migration history and published tool versions stay intact.
 * This is for negative rollback-guard tests, not for verifying a successful DOWN.
 */
export async function probeBlockedRollback(pool: pg.Pool, name: string): Promise<void> {
  if (!/^\d{4}_[a-z0-9_]+$/.test(name)) throw new Error('Invalid migration name');
  const sql = await readFile(`${migrationDirectory}/${name}.down.sql`, 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
  } finally {
    try { await client.query('ROLLBACK'); }
    finally { client.release(); }
  }
}
