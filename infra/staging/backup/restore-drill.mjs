// Parte Node do ensaio de restauração (ver restore-drill.sh).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import pg from 'pg';
import { tableManifest } from '../dist/scripts/verified-backup.js';

const [dump, dir] = process.argv.slice(2);
const expected = JSON.parse(await readFile(join(dir, 'verification.json'), 'utf8'));
const roles = JSON.parse(await readFile(join(dir, 'roles.json'), 'utf8'));
const fail = code => { console.log(JSON.stringify({ code })); process.exit(1); };

const sha256 = createHash('sha256').update(await readFile(dump)).digest('hex');
if (sha256 !== expected.sha256) fail('DECRYPTED_DUMP_SHA256_MISMATCH');
console.log(JSON.stringify({ code: 'DECRYPTED_DUMP_SHA256_OK' }));

const base = new URL(process.env.DRILL_URL), ident = s => '"' + s.replaceAll('"', '""') + '"';
const admin = new pg.Client({ connectionString: Object.assign(new URL(base), { pathname: '/postgres' }).toString() });
await admin.connect();
for (const role of roles) if (role !== 'restore_admin') await admin.query(`CREATE ROLE ${ident(role)} NOLOGIN`);
await admin.query('CREATE DATABASE acolira_restore_drill');
await admin.end();

const restored = spawnSync(join(process.env.PG_BIN, 'pg_restore'), ['--exit-on-error', '--single-transaction', '--no-password',
  '-h', base.hostname, '-p', base.port, '-U', 'restore_admin', '-d', 'acolira_restore_drill', dump], { stdio: 'ignore' });
if (restored.status !== 0) fail('DRILL_RESTORE_FAILED');

const client = new pg.Client({ connectionString: Object.assign(new URL(base), { pathname: '/acolira_restore_drill' }).toString() });
await client.connect();
await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
await client.query("SET LOCAL row_security=off; SET LOCAL timezone='UTC'; SET LOCAL DateStyle='ISO, YMD'");
const actual = await tableManifest(client);
await client.query('ROLLBACK'); await client.end();
if (JSON.stringify(actual) !== JSON.stringify(expected.tables)) fail('DRILL_TABLE_INTEGRITY_MISMATCH');
const rows = Object.values(actual).reduce((a, t) => a + t.count, 0);
console.log(JSON.stringify({ code: 'RESTORE_DRILL_OK', tables: Object.keys(actual).length, rows }));
