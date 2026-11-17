import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { assertDisposableCluster, isolatedTestUrl } from './helpers/database.js';

const admin = new pg.Pool({ connectionString: isolatedTestUrl().toString() });
beforeAll(async () => { await assertDisposableCluster(admin); });
afterAll(async () => { await admin.end(); });

// Fixtures are introduced only after the physical container identity was
// verified. Always remove the exact resource created, even if an assertion fails.
it('refuses a real cluster containing a foreign database without changing runtime credentials', async () => {
  const name = 'foreign_probe_' + randomBytes(6).toString('hex');
  const before = (await admin.query("SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('acolira_app','acolira_migrator') ORDER BY rolname")).rows;
  await admin.query(`CREATE DATABASE "${name}"`);
  try {
    await expect(assertDisposableCluster(admin)).rejects.toThrow(/not exclusive/);
    expect((await admin.query("SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('acolira_app','acolira_migrator') ORDER BY rolname")).rows).toEqual(before);
  } finally { await admin.query(`DROP DATABASE "${name}"`); }
});

it('refuses a real foreign role without changing that role', async () => {
  const name = 'foreign_probe_' + randomBytes(6).toString('hex');
  await admin.query(`CREATE ROLE "${name}" NOLOGIN`);
  try {
    await expect(assertDisposableCluster(admin)).rejects.toThrow(/not exclusive/);
    expect((await admin.query('SELECT rolcanlogin,rolpassword FROM pg_authid WHERE rolname=$1', [name])).rows).toEqual([{ rolcanlogin: false, rolpassword: null }]);
  } finally { await admin.query(`DROP ROLE "${name}"`); }
});
