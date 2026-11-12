import { readdir, readFile } from 'node:fs/promises';
import type pg from 'pg';
import { decodeMigrationSql, matchesMigrationChecksum, migrationChecksum } from './migration-checksum.js';

/**
 * Pick only the explicitly approved migrations, with an optional *exact* known
 * trailing migration still pending. A missing later migration is acceptable;
 * an unknown extra migration is never accepted, even if it appears after preflight.
 * Without this explicit option every caller retains the original strict rule.
 */
export function selectPendingMigrations(
  pending: readonly string[],
  expectedPending?: readonly string[],
  options: { allowedLaterPending?: readonly string[] } = {},
): readonly string[] {
  const later = options.allowedLaterPending;
  if (later && (!expectedPending?.length || !later.length)) {
    throw new Error('Explicit migration batches required');
  }
  if (!expectedPending) return pending;
  const actual = JSON.stringify(pending);
  const exact = actual === JSON.stringify(expectedPending);
  const withApprovedLater = later && actual === JSON.stringify([...expectedPending, ...later]);
  if (!exact && !withApprovedLater) throw new Error('Unexpected pending migrations');
  return later ? pending.slice(0, expectedPending.length) : pending;
}

export async function migrate(
  pool: pg.Pool,
  directory: string,
  direction: 'up' | 'down',
  expectedPending?: readonly string[],
  options: { allowedLaterPending?: readonly string[] } = {},
): Promise<void> {
  if (options.allowedLaterPending && direction !== 'up') {
    throw new Error('Approved trailing migrations apply only to forward releases');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(719035120)");
    const role = await client.query<{ allowed: boolean }>(`SELECT current_user = 'acolira_migrator' AS allowed`);
    if (!role.rows[0]?.allowed) throw new Error('Migration role required');
    await client.query(`CREATE SCHEMA IF NOT EXISTS migrations AUTHORIZATION acolira_migrator`);
    await client.query(`REVOKE ALL ON SCHEMA migrations FROM PUBLIC`);
    await client.query(`CREATE TABLE IF NOT EXISTS migrations.applied (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const filenames = (await readdir(directory)).filter(n => /^\d{4}_[a-z0-9_]+\.up\.sql$/.test(n)).sort();
    const files = await Promise.all(filenames.map(async name => {
      const sql = decodeMigrationSql(await readFile(`${directory}/${name}`));
      return { name, sql, checksum: migrationChecksum(sql) };
    }));
    const applied = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM migrations.applied ORDER BY name');
    for (const [index, row] of applied.rows.entries()) {
      const file = files[index];
      if (!file || file.name !== row.name || !matchesMigrationChecksum(file.name, file.sql, row.checksum)) throw new Error('Migration history mismatch');
    }
    const pending = files.slice(applied.rows.length);
    const selected = selectPendingMigrations(pending.map(f => f.name), expectedPending, options);
    if (direction === 'up') {
      for (const file of pending.slice(0, selected.length)) {
        await client.query(file.sql);
        await client.query('INSERT INTO migrations.applied(name, checksum) VALUES ($1, $2)', [file.name, file.checksum]);
      }
    } else {
      const last = applied.rows.at(-1);
      if (last) {
        await client.query(decodeMigrationSql(await readFile(`${directory}/${last.name.replace('.up.sql', '.down.sql')}`)));
        await client.query('DELETE FROM migrations.applied WHERE name = $1', [last.name]);
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
