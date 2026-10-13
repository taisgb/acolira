import { randomUUID } from 'node:crypto';
import { v7 } from 'uuid';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { assertRuntimeRole } from '../../src/infrastructure/database/pool.js';
import { transactionOrm } from '../../src/infrastructure/database/orm.js';
import { sql } from 'drizzle-orm';

// Never skip silently and never operate on a development/production database.
const url = process.env.TEST_DATABASE_ADMIN_URL;
if (!url || !/^\/acolira_test(?:_[a-z0-9]+)?$/.test(new URL(url).pathname)) throw new Error('Dedicated TEST_DATABASE_ADMIN_URL with database acolira_test[_suffix] required');
const admin = new pg.Pool({ connectionString: url });
let migrator: pg.Pool;
let runtime: pg.Pool;
const directory = fileURLToPath(new URL('../../migrations', import.meta.url));
const patientA = { userId: randomUUID(), role: 'PATIENT' as const };
const patientB = { userId: randomUUID(), role: 'PATIENT' as const };
const noteId = randomUUID();

beforeAll(async () => {
  const version = await admin.query('SHOW server_version_num');
  expect(Number(version.rows[0].server_version_num)).toBeGreaterThanOrEqual(170000);
  expect(Number(version.rows[0].server_version_num)).toBeLessThan(180000);
  // Roles are local to this isolated test cluster. Passwords are ephemeral.
  const password = randomUUID();
  for (const role of ['acolira_migrator', 'acolira_app']) {
    await admin.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$`);
    await admin.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
  }
  const dbName = new URL(url).pathname.slice(1);
  await admin.query(`REVOKE ALL ON DATABASE "${dbName}" FROM PUBLIC`);
  await admin.query(`GRANT CONNECT, CREATE ON DATABASE "${dbName}" TO acolira_migrator`);
  await admin.query(`GRANT CONNECT ON DATABASE "${dbName}" TO acolira_app`);
  await admin.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  function asRole(role: string) { const u = new URL(url!); u.username = role; u.password = password; return new pg.Pool({ connectionString: u.toString(), max: 1 }); }
  migrator = asRole('acolira_migrator'); runtime = asRole('acolira_app');
  await migrate(migrator, directory, 'up');
});
afterAll(async () => {
  try {
    if (migrator) {
      await migrator.query('DROP TABLE IF EXISTS app.rls_probe');
      while ((await migrator.query('SELECT name FROM migrations.applied')).rowCount) await migrate(migrator, directory, 'down');
    }
  } finally { await Promise.all([admin.end(), migrator?.end(), runtime?.end()]); }
});

describe.sequential('real PostgreSQL foundation', () => {
  it('applies migrations idempotently, rolls back and reapplies', async () => {
    await migrate(migrator, directory, 'up');
    expect((await migrator.query('SELECT * FROM migrations.applied')).rowCount).toBe(32);
    await migrate(migrator,directory,'down'); // 0032 product feedback
    await migrate(migrator,directory,'down'); // 0031 professional space refinement
    await migrate(migrator,directory,'down'); // 0030 professional space
    await migrate(migrator,directory,'down'); // 0029 invitation onboarding
    await migrate(migrator,directory,'down'); // 0028 push devices
    await migrate(migrator,directory,'down'); // 0027 canonical catalog
    await migrate(migrator,directory,'down'); // 0026 Beta/Trial alignment
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    expect((await migrator.query("SELECT to_regclass('app.tools') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regprocedure('care_api.audit_report(uuid)') AS fn")).rows[0].fn).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.emotion_variants') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.session_items') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('auth_private.password_reset_tokens') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regprocedure('care_api.audit_analytics(uuid,boolean)') AS fn")).rows[0].fn).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('auth_private.admin_mfa') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.shared_session_items') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.subscriptions') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.private_session_notes') AS tbl")).rows[0].tbl).not.toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.private_session_notes') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regclass('app.users') AS tbl")).rows[0].tbl).toBeNull();
    await migrate(migrator, directory, 'down');
    expect((await migrator.query("SELECT to_regnamespace('app') AS ns")).rows[0].ns).toBeNull();
    await migrate(migrator, directory, 'up');
  },60000); // Full up/down/reapply covers the complete migration chain; allow cold-disk DDL time.
  it('refuses to discard or automatically disclose existing legacy notes during consolidation',async()=>{
    await migrate(migrator,directory,'down'); // 0032 product feedback
    await migrate(migrator,directory,'down'); // 0031 professional space refinement
    await migrate(migrator,directory,'down'); // 0030 professional space
    await migrate(migrator,directory,'down'); // 0029 invitation onboarding
    await migrate(migrator,directory,'down'); // 0028 push devices
    await migrate(migrator,directory,'down'); // 0027 canonical catalog
    await migrate(migrator,directory,'down'); // 0026 Beta/Trial alignment
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');
    await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');await migrate(migrator,directory,'down');const owner=v7(),note=v7();
    try {
      await admin.query("INSERT INTO app.users(id,email,role,display_name) VALUES($1,$2,'PATIENT','Migration fixture')",[owner,`${owner}@example.com`]);
      await admin.query("INSERT INTO app.private_session_notes(id,patient_id,content_encrypted) VALUES($1,$2,'{}')",[note,owner]);
      await expect(migrate(migrator,directory,'up')).rejects.toThrow('Legacy session content exists');
      expect((await admin.query('SELECT id FROM app.private_session_notes WHERE id=$1',[note])).rowCount).toBe(1);
      expect((await admin.query("SELECT to_regclass('app.session_items') AS tbl")).rows[0].tbl).toBeNull();
    } finally {
      await admin.query('DELETE FROM app.private_session_notes WHERE id=$1',[note]);
      // Rebuild this isolated fixture: historical catalog rollbacks intentionally retain newer IDs.
      while ((await migrator.query('SELECT name FROM migrations.applied')).rowCount) await migrate(migrator,directory,'down');
      await migrate(migrator,directory,'up');
    }
  });
  it('rejects elevated runtime credentials and runtime migrations', async () => {
    await expect(assertRuntimeRole(runtime)).resolves.toBeUndefined();
    await expect(assertRuntimeRole(admin)).rejects.toThrow();
    await expect(assertRuntimeRole(migrator)).rejects.toThrow();
    await expect(migrate(runtime, directory, 'up')).rejects.toThrow();
  });
  it('tests deny-by-default and read/write RLS with multiple identities', async () => {
    // Fixture only: this is not the private notes domain implementation.
    await migrator.query(`CREATE TABLE app.rls_probe (id uuid PRIMARY KEY, owner_id uuid NOT NULL, value text NOT NULL);
      ALTER TABLE app.rls_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE app.rls_probe FORCE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.rls_probe TO acolira_app;
      CREATE POLICY patient_only ON app.rls_probe TO acolira_app
      USING (owner_id = app.current_user_id() AND app.current_app_role() = 'PATIENT')
      WITH CHECK (owner_id = app.current_user_id() AND app.current_app_role() = 'PATIENT')`);
    await withIdentity(runtime, patientA, async c => { await c.query('INSERT INTO app.rls_probe VALUES ($1,$2,$3)', [noteId, patientA.userId, 'encrypted-fixture']); });
    await withIdentity(runtime, patientA, async c => {
      expect((await transactionOrm(c).execute(sql`SELECT id FROM app.rls_probe`)).rowCount).toBe(1);
    });
    for (const identity of [patientB, { ...patientA, role: 'PSYCHOLOGIST' as const }, { ...patientA, role: 'ADMIN' as const }]) {
      await withIdentity(runtime, identity, async c => {
        expect((await c.query('SELECT * FROM app.rls_probe')).rowCount).toBe(0);
        expect((await c.query('UPDATE app.rls_probe SET value=$1 WHERE id=$2', ['changed', noteId])).rowCount).toBe(0);
        expect((await c.query('DELETE FROM app.rls_probe WHERE id=$1', [noteId])).rowCount).toBe(0);
      });
      await expect(withIdentity(runtime, identity, c => c.query('INSERT INTO app.rls_probe VALUES ($1,$2,$3)', [randomUUID(), patientA.userId, 'forged']))).rejects.toMatchObject({ code: '42501' });
    }
    await expect(withIdentity(runtime, patientA, c => c.query('UPDATE app.rls_probe SET owner_id=$1 WHERE id=$2', [patientB.userId, noteId]))).rejects.toMatchObject({ code: '42501' });
  });
  it('clears identity after commit and rollback on the same pooled connection', async () => {
    await withIdentity(runtime, patientA, async c => { expect((await c.query('SELECT app.current_user_id() AS id')).rows[0].id).toBe(patientA.userId); });
    expect((await runtime.query('SELECT app.current_user_id() AS id')).rows[0].id).toBeNull();
    await expect(withIdentity(runtime, patientA, async () => { throw new Error('abort'); })).rejects.toThrow('abort');
    expect((await runtime.query('SELECT app.current_user_id() AS id')).rows[0].id).toBeNull();
    expect((await runtime.query('SELECT * FROM app.rls_probe')).rowCount).toBe(0);
  });
  it('rejects tampering with previously applied migrations', async () => {
    const saved = (await migrator.query<{name:string;checksum:string}>('SELECT name,checksum FROM migrations.applied')).rows;
    await migrator.query("UPDATE migrations.applied SET checksum='changed'");
    await expect(migrate(migrator, directory, 'up')).rejects.toThrow('Migration history mismatch');
    for (const row of saved) await migrator.query('UPDATE migrations.applied SET checksum=$1 WHERE name=$2', [row.checksum,row.name]);
  });
});




