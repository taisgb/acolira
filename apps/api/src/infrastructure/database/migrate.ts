import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type pg from 'pg';

export async function migrate(pool: pg.Pool, directory: string, direction: 'up' | 'down', expectedPending?: readonly string[]): Promise<void> {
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
      const sql = await readFile(`${directory}/${name}`, 'utf8');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    }));
    const applied = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM migrations.applied ORDER BY name');
    for (const [index, row] of applied.rows.entries()) {
      const file = files[index];
      if (!file || file.name !== row.name || file.checksum !== row.checksum) throw new Error('Migration history mismatch');
    }
    if (expectedPending && JSON.stringify(files.slice(applied.rows.length).map(f=>f.name)) !== JSON.stringify(expectedPending)) throw new Error('Unexpected pending migrations');
    if (direction === 'up') {
      for (const file of files.slice(applied.rows.length)) {
        await client.query(file.sql);
        await client.query('INSERT INTO migrations.applied(name, checksum) VALUES ($1, $2)', [file.name, file.checksum]);
      }
    } else {
      const last = applied.rows.at(-1);
      if (last) {
        await client.query(await readFile(`${directory}/${last.name.replace('.up.sql', '.down.sql')}`, 'utf8'));
        await client.query('DELETE FROM migrations.applied WHERE name = $1', [last.name]);
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
