import type pg from 'pg';

export class DatabaseSecurityTimeoutError extends Error {
  constructor() { super('Database security verification timed out; check database load and locks'); }
}

/** Catalog checks have a bounded budget of their own; never leak it into API queries. */
export async function withSecurityCheck<T>(pool: pg.Pool, check: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout = '30s'");
    await client.query("SET LOCAL transaction_timeout = '60s'");
    return await check(client);
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === '57014' || code === '25P04') throw new DatabaseSecurityTimeoutError();
    throw error;
  } finally {
    // Rollback also ends successful read-only checks and restores SET LOCAL values.
    try { await client.query('ROLLBACK'); }
    catch { discard = true; }
    client.release(discard);
  }
}
