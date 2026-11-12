import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { decodeMigrationSql, migrationChecksum } from '../../src/infrastructure/database/migration-checksum.js';
import legacyChecksums from '../../src/infrastructure/database/legacy-migration-checksums.json' with { type: 'json' };

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

async function fixture(files: Record<string, string>) {
  const directory = await mkdtemp(join(tmpdir(), 'acolira-migration-test-'));
  directories.push(directory);
  await Promise.all(Object.entries(files).map(([name, sql]) => writeFile(join(directory, name), sql)));
  return directory;
}

function database(applied: { name: string; checksum: string }[], options: { allowed?: boolean; failSql?: string } = {}) {
  const query = vi.fn(async (sql: string) => {
    if (sql === options.failSql) throw new Error('SQL rejected');
    if (sql.includes('current_user')) return { rows: [{ allowed: options.allowed ?? true }] };
    if (sql === 'SELECT name, checksum FROM migrations.applied ORDER BY name') return { rows: applied };
    return { rows: [] };
  });
  const release = vi.fn();
  return { query, release, pool: { connect: async () => ({ query, release }) } as unknown as pg.Pool };
}

describe('migration history enforcement', () => {
  it('accepts an audited mixed history, executes canonical SQL, and never rewrites checksums', async () => {
    const name = '0008_analytics.up.sql';
    const old = await readFile(new URL(`../../migrations/${name}`, import.meta.url), 'utf8');
    const directory = await fixture({ [name]: old, '0009_example.up.sql': 'SELECT 9;\r\n' });
    const applied = [{ name, checksum: legacyChecksums[name].legacy }];
    const db = database(applied);
    await migrate(db.pool, directory, 'up', ['0009_example.up.sql']);
    expect(db.query).toHaveBeenCalledWith('SELECT 9;\n');
    expect(db.query).toHaveBeenCalledWith('INSERT INTO migrations.applied(name, checksum) VALUES ($1, $2)', ['0009_example.up.sql', migrationChecksum('SELECT 9;\n')]);
    expect(db.query).toHaveBeenCalledWith('COMMIT');
    expect(db.query.mock.calls.some(([sql]) => /^(UPDATE|DELETE)\b/.test(sql))).toBe(false);
    expect(applied).toEqual([{ name, checksum: legacyChecksums[name].legacy }]);
    expect(db.release).toHaveBeenCalledOnce();
  });

  it.each(['changed SQL', 'renamed file', 'missing file', 'unknown checksum'])('rolls back and refuses pending SQL for %s', async scenario => {
    const name = '0008_analytics.up.sql';
    const old = decodeMigrationSql(await readFile(new URL(`../../migrations/${name}`, import.meta.url)));
    const files: Record<string, string> = { '0009_example.up.sql': 'SELECT 9;\n' };
    if (scenario !== 'missing file') files[scenario === 'renamed file' ? '0008_renamed.up.sql' : name] = old + (scenario === 'changed SQL' ? ' ' : '');
    const directory = await fixture(files);
    const db = database([{ name, checksum: scenario === 'unknown checksum' ? '0'.repeat(64) : legacyChecksums[name].legacy }]);
    await expect(migrate(db.pool, directory, 'up')).rejects.toThrow('Migration history mismatch');
    expect(db.query).toHaveBeenCalledWith('ROLLBACK');
    expect(db.query).not.toHaveBeenCalledWith('SELECT 9;\n');
    expect(db.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO migrations.applied'))).toBe(false);
    expect(db.release).toHaveBeenCalledOnce();
  });

  it('retains role enforcement and atomic rollback on SQL failure', async () => {
    const directory = await fixture({ '0001_example.up.sql': 'SELECT 1;\r\n' });
    const denied = database([], { allowed: false });
    await expect(migrate(denied.pool, directory, 'up')).rejects.toThrow('Migration role required');
    expect(denied.query).toHaveBeenCalledWith('ROLLBACK');
    const failed = database([], { failSql: 'SELECT 1;\n' });
    await expect(migrate(failed.pool, directory, 'up')).rejects.toThrow('SQL rejected');
    expect(failed.query).toHaveBeenCalledWith('ROLLBACK');
    expect(failed.query).not.toHaveBeenCalledWith('COMMIT');
    expect(failed.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO migrations.applied'))).toBe(false);
  });

  it('validates CRLF legacy history before canonicalizing a down migration', async () => {
    const directory = await fixture({ '0001_example.up.sql': 'SELECT 1;\n', '0001_example.down.sql': 'SELECT 2;\r\n' });
    const db = database([{ name: '0001_example.up.sql', checksum: migrationChecksum('SELECT 1;\r\n') }]);
    await migrate(db.pool, directory, 'down');
    expect(db.query).toHaveBeenCalledWith('SELECT 2;\n');
    expect(db.query).toHaveBeenCalledWith('DELETE FROM migrations.applied WHERE name = $1', ['0001_example.up.sql']);
    expect(db.query).toHaveBeenCalledWith('COMMIT');
  });
});
