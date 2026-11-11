import pg from 'pg';
import { withSecurityCheck, DatabaseSecurityTimeoutError } from '../../src/infrastructure/database/security-check.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from './helpers/database.js';
import { assertDatabaseSecurity, assertDatabaseSecurityInvariants } from '../../src/infrastructure/database/security.js';
import { assertRuntimeRole } from '../../src/infrastructure/database/pool.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => { db = await createTestDatabase(); });
afterAll(async () => { await db?.close(); });
async function drift(change: string, restore: string) {
  try {
    await db.admin.query(change);
    await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow();
  } finally { await db.admin.query(restore); }
  await expect(assertDatabaseSecurity(db.runtime)).resolves.toBeUndefined();
}

describe.sequential('database security deployment guard', () => {
  it('accepts the migrated least-privilege runtime and rejects admin/migrator', async () => {
    await expect(assertDatabaseSecurity(db.runtime)).resolves.toBeUndefined();
    await expect(assertDatabaseSecurity(db.admin)).rejects.toThrow();
    await expect(assertDatabaseSecurity(db.migrator)).rejects.toThrow();
  });
  it.each(['DISABLE ROW LEVEL SECURITY', 'NO FORCE ROW LEVEL SECURITY'])(
    'fails closed when notes have %s', async clause => {
      await drift(`ALTER TABLE app.session_items ${clause}`,
        'ALTER TABLE app.session_items ENABLE ROW LEVEL SECURITY; ALTER TABLE app.session_items FORCE ROW LEVEL SECURITY');
    });
  it.each([
    ['SELECT ON auth_private.admin_mfa', 'SELECT ON auth_private.admin_mfa'],
    ['SELECT ON auth_private.credentials', 'SELECT ON auth_private.credentials'],
    ['SELECT(token_hash) ON app.invitations', 'SELECT(token_hash) ON app.invitations'],
    ['UPDATE(role) ON app.users', 'UPDATE(role) ON app.users'],
    ['TRUNCATE ON app.session_items', 'TRUNCATE ON app.session_items'],
    ['DELETE ON app.emotional_records', 'DELETE ON app.emotional_records'],
    ['CREATE ON SCHEMA app', 'CREATE ON SCHEMA app'],
  ])('rejects excessive runtime grant %s', async (grant, revoke) => {
    await drift(`GRANT ${grant} TO acolira_app`, `REVOKE ${revoke} FROM acolira_app`);
  });
  it('rejects PUBLIC access even when runtime already has the same permission', async () => {
    await drift('GRANT SELECT ON app.session_items TO PUBLIC', 'REVOKE SELECT ON app.session_items FROM PUBLIC');
  });
  it('rejects a public policy that would broaden all readers', async () => {
    await drift('CREATE POLICY unsafe_public ON app.session_items FOR SELECT TO PUBLIC USING(true)',
      'DROP POLICY unsafe_public ON app.session_items');
  });
  it('rejects an additional permissive runtime policy and altered ownership predicates', async () => {
    await drift('CREATE POLICY unsafe_runtime ON app.session_items FOR SELECT TO acolira_app USING(true)',
      'DROP POLICY unsafe_runtime ON app.session_items');
    await drift('ALTER POLICY session_items_read ON app.session_items USING(true)',
      "ALTER POLICY session_items_read ON app.session_items USING(app.can_read_record(patient_id,created_at) AND app.can_read_record(patient_id,authored_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()))");
  });
  it('rejects the obsolete session policy before phase 4 migration is applied', async () => {
    await drift('ALTER POLICY sessions_read_self ON app.sessions USING(user_id=app.current_user_id())',
      "ALTER POLICY sessions_read_self ON app.sessions USING(user_id=app.current_user_id() AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST') OR app.admin_authorized()))");
  });
  it('requires the analytics audit contract before serving the new API', async()=>{
    await drift('ALTER FUNCTION care_api.audit_analytics(uuid,boolean) RENAME TO audit_analytics_probe',
      'ALTER FUNCTION care_api.audit_analytics_probe(uuid,boolean) RENAME TO audit_analytics');
  });
  it('requires the PDF audit function and its restricted grant',async()=>{
    await drift('ALTER FUNCTION care_api.audit_report(uuid) RENAME TO audit_report_probe',
      'ALTER FUNCTION care_api.audit_report_probe(uuid) RENAME TO audit_report');
    await drift('REVOKE EXECUTE ON FUNCTION care_api.audit_report(uuid) FROM acolira_app',
      'GRANT EXECUTE ON FUNCTION care_api.audit_report(uuid) TO acolira_app');
  });
  it('rejects PUBLIC function execution and unsafe definer search paths', async () => {
    await drift('GRANT EXECUTE ON FUNCTION care_api.patient_summary(uuid) TO PUBLIC',
      'REVOKE EXECUTE ON FUNCTION care_api.patient_summary(uuid) FROM PUBLIC');
    await drift('ALTER FUNCTION care_api.patient_summary(uuid) SET search_path=public,pg_catalog',
      'ALTER FUNCTION care_api.patient_summary(uuid) SET search_path=pg_catalog');
  });
  it('rejects inherited privileges even when inheritance is disabled', async () => {
    try {
      await db.admin.query('GRANT pg_read_all_data TO acolira_app WITH INHERIT FALSE');
      await expect(assertRuntimeRole(db.runtime)).rejects.toThrow('Unsafe database runtime role');
    } finally { await db.admin.query('REVOKE pg_read_all_data FROM acolira_app'); }
    await expect(assertDatabaseSecurity(db.runtime)).resolves.toBeUndefined();
  });
  it('rejects membership that elevates the SECURITY DEFINER owner', async () => {
    await drift('GRANT pg_read_all_data TO acolira_migrator', 'REVOKE pg_read_all_data FROM acolira_migrator');
  });
  it('rejects unexpected tables and missing required tables', async () => {
    await drift('CREATE TABLE app.unreviewed(id integer)', 'DROP TABLE app.unreviewed');
    await drift('ALTER TABLE app.session_items RENAME TO missing_notes',
      'ALTER TABLE app.missing_notes RENAME TO session_items');
  });
  it('returns sanitized 503 on readiness drift and recovers after repair', async () => {
    const app = await buildApp(loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'}),
      {checkDatabase:()=>assertDatabaseSecurity(db.runtime)});
    try {
      expect((await app.inject('/api/v1/health/ready')).statusCode).toBe(200);
      await db.admin.query('ALTER TABLE app.emotional_records DISABLE ROW LEVEL SECURITY');
      const response=await app.inject('/api/v1/health/ready');
      expect(response.statusCode).toBe(503);expect(response.json()).toEqual({status:'unavailable'});
      expect((await app.inject('/api/v1/health/live')).statusCode).toBe(200);
    } finally {await db.admin.query('ALTER TABLE app.emotional_records ENABLE ROW LEVEL SECURITY');await app.close();}
  });
});

describe('security-check timeout isolation', () => {
  it('allows a catalog check beyond 5s and restores runtime timeout on the same connection', async () => {
    const pool = new pg.Pool({...db.runtime.options,max:1,statement_timeout:5000});
    try {
      const before = (await pool.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await withSecurityCheck(pool, async client => {
        expect((await client.query('SHOW statement_timeout')).rows[0].statement_timeout).toBe('30s');
        expect((await client.query('SHOW transaction_timeout')).rows[0].transaction_timeout).toBe('1min');
        expect((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only).toBe('on');
        await client.query('SELECT pg_sleep(5.2)');
      });
      expect((await pool.query('SHOW statement_timeout')).rows[0].statement_timeout).toBe('5s');
      expect((await pool.query('SHOW transaction_timeout')).rows[0].transaction_timeout).toBe('0');
      expect((await pool.query('SELECT pg_backend_pid() AS pid')).rows[0].pid).toBe(before);
      await expect(pool.query('SELECT pg_sleep(5.2)')).rejects.toMatchObject({code:'57014'});
    } finally { await pool.end(); }
  });
  it('fails closed on cancellation and rolls back settings before reusing the connection', async () => {
    const pool = new pg.Pool({...db.runtime.options,max:1,statement_timeout:5000});
    try {
      await expect(withSecurityCheck(pool, async client => {
        await client.query("SET LOCAL statement_timeout = '50ms'");
        await client.query('SELECT pg_sleep(1)');
      })).rejects.toBeInstanceOf(DatabaseSecurityTimeoutError);
      expect((await pool.query('SHOW statement_timeout')).rows[0].statement_timeout).toBe('5s');
      await expect(assertDatabaseSecurity(pool)).resolves.toBeUndefined();
      expect((await pool.query('SHOW statement_timeout')).rows[0].statement_timeout).toBe('5s');
    } finally { await pool.end(); }
  });
});

describe.sequential('version-independent security invariants', () => {
  async function violates(pool: pg.Pool, change: string, restore: string) {
    try {
      await pool.query(change);
      await expect(assertDatabaseSecurityInvariants(db.runtime)).rejects.toThrow('Unsafe database security configuration');
    } finally { await pool.query(restore); }
    await expect(assertDatabaseSecurityInvariants(db.runtime)).resolves.toBeUndefined();
  }
  it('accepts the complete current schema', async () => {
    await expect(assertDatabaseSecurityInvariants(db.runtime)).resolves.toBeUndefined();
  });
  it('detects tables in app without enabled and forced RLS', async () => {
    await violates(db.migrator, 'CREATE TABLE app.invariant_probe(id integer)', 'DROP TABLE app.invariant_probe');
    await violates(db.migrator,
      'CREATE TABLE app.invariant_probe(id integer); ALTER TABLE app.invariant_probe ENABLE ROW LEVEL SECURITY',
      'DROP TABLE app.invariant_probe');
  });
  it('detects SECURITY DEFINER functions without a fixed search_path', async () => {
    const create = (config: string) => `CREATE FUNCTION app.invariant_probe() RETURNS integer LANGUAGE sql SECURITY DEFINER ${config} AS 'SELECT 1'`;
    await violates(db.migrator, create(''), 'DROP FUNCTION app.invariant_probe()');
    await violates(db.migrator, create('SET search_path=public,pg_catalog'), 'DROP FUNCTION app.invariant_probe()');
    await db.migrator.query(create('SET search_path=pg_catalog'));
    try { await expect(assertDatabaseSecurityInvariants(db.runtime)).resolves.toBeUndefined(); }
    finally { await db.migrator.query('DROP FUNCTION app.invariant_probe()'); }
  });
  it('detects PUBLIC privileges on tables, functions and private schemas', async () => {
    await violates(db.migrator, 'GRANT SELECT ON app.plans TO PUBLIC', 'REVOKE SELECT ON app.plans FROM PUBLIC');
    await violates(db.migrator, 'GRANT EXECUTE ON FUNCTION app.current_user_id() TO PUBLIC', 'REVOKE EXECUTE ON FUNCTION app.current_user_id() FROM PUBLIC');
    await violates(db.migrator, 'GRANT USAGE ON SCHEMA auth_private TO PUBLIC', 'REVOKE USAGE ON SCHEMA auth_private FROM PUBLIC');
  });
  it('detects direct runtime access to private tables', async () => {
    await violates(db.migrator, 'GRANT SELECT ON auth_private.credentials TO acolira_app', 'REVOKE SELECT ON auth_private.credentials FROM acolira_app');
    await violates(db.migrator, 'GRANT UPDATE (user_id) ON auth_private.credentials TO acolira_app', 'REVOKE UPDATE (user_id) ON auth_private.credentials FROM acolira_app');
  });
  it('detects an elevated or owning runtime role', async () => {
    await violates(db.admin, 'GRANT pg_read_all_data TO acolira_app', 'REVOKE pg_read_all_data FROM acolira_app');
    await violates(db.admin, 'ALTER ROLE acolira_app BYPASSRLS', 'ALTER ROLE acolira_app NOBYPASSRLS');
    await violates(db.admin, 'ALTER ROLE acolira_app CREATEDB', 'ALTER ROLE acolira_app NOCREATEDB');
    await db.migrator.query('CREATE TABLE app.invariant_probe(id integer); ALTER TABLE app.invariant_probe ENABLE ROW LEVEL SECURITY; ALTER TABLE app.invariant_probe FORCE ROW LEVEL SECURITY');
    try { await violates(db.admin, 'ALTER TABLE app.invariant_probe OWNER TO acolira_app', 'ALTER TABLE app.invariant_probe OWNER TO acolira_migrator'); }
    finally { await db.migrator.query('DROP TABLE app.invariant_probe'); }
  });
});
