import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { Config } from '../../config/env.js';

export function createPool(config: Config): pg.Pool {
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
    statement_timeout: 5000, idle_in_transaction_session_timeout: 10000,
    ssl: config.DATABASE_SSL ? { rejectUnauthorized: true, ...(config.DATABASE_CA_FILE ? { ca: readFileSync(config.DATABASE_CA_FILE, 'utf8') } : {}) } : false,
  });
  // Never allow an idle socket error to print connection details or crash unhandled.
  pool.on('error', () => process.stderr.write('Database connection unavailable\n'));
  return pool;
}

export async function assertRuntimeRole(pool: pg.Pool | pg.PoolClient): Promise<void> {
  const result = await pool.query<{ unsafe: boolean }>(`
    SELECT r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
      OR EXISTS (SELECT 1 FROM pg_roles granted WHERE granted.oid<>r.oid
        AND granted.rolname<>'acolira_app' AND pg_has_role(current_user, granted.oid, 'MEMBER'))
      OR NOT pg_has_role(current_user, 'acolira_app', 'MEMBER') AS unsafe
    FROM pg_roles r WHERE r.rolname = current_user`);
  if (result.rows[0]?.unsafe !== false) throw new Error('Unsafe database runtime role');
}
