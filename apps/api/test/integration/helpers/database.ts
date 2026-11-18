import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { assertDisposableContainer } from '../../../../../tools/disposable-postgres.mjs';
import { migrate } from '../../../src/infrastructure/database/migrate.js';

export const migrationDirectory = fileURLToPath(new URL('../../../migrations',import.meta.url));
const verifiedMigrators = new WeakSet<pg.Pool>();
export function isolatedTestUrl() {
  const value=process.env.TEST_DATABASE_ADMIN_URL;
  if(!value)throw new Error('Dedicated TEST_DATABASE_ADMIN_URL required');
  const url=new URL(value);
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!/^\/acolira_test(?:_[a-z0-9]+)?$/.test(url.pathname))throw new Error('Dedicated local acolira_test database required');
  return url;
}
// OP-02: roles are cluster-wide, so a database named acolira_test does not
// prove isolation. Before ALTER ROLE or destructive teardown, require an
// explicit disposable declaration and a cluster that holds nothing else.
// Keep in sync with apps/web/scripts/disposable-postgres.mjs (OP-01).
const disposableDatabase=/^(?:acolira_test(?:_[a-z0-9_]+)?|acolira_restore_[0-9]+)$/;
const clusterRoles=new Set(['acolira_migrator','acolira_app']);
export async function assertDisposableCluster(admin: Pick<pg.Pool,'query'>) {
  isolatedTestUrl();
  if(process.env.ACOLIRA_DISPOSABLE_POSTGRES!=='1')throw new Error('Set ACOLIRA_DISPOSABLE_POSTGRES=1 only for a dedicated, disposable PostgreSQL cluster');
  const databases=(await admin.query<{datname:string}>("SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'")).rows.filter(row=>!disposableDatabase.test(row.datname));
  const roles=(await admin.query<{rolname:string}>("SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' AND rolname <> current_user")).rows.filter(row=>!clusterRoles.has(row.rolname));
  if(databases.length||roles.length)throw new Error(`PostgreSQL cluster is not exclusive to Acolira tests (${databases.length} foreign databases, ${roles.length} foreign roles); refusing to alter global roles`);
  await assertDisposableContainer(admin);
}
export async function rollbackThroughMigration(migrator: pg.Pool, target: string) {
  isolatedTestUrl();
  if (!verifiedMigrators.has(migrator)) throw new Error('Rollback requires a verified disposable test pool');
  const names = (await migrator.query<{name:string}>('SELECT name FROM migrations.applied ORDER BY name DESC')).rows.map(row=>row.name);
  const end = names.indexOf(target);
  if(end < 0) throw new Error('Requested rollback boundary is not applied');
  const removed = names.slice(0,end+1);
  for(const name of removed){
    const current = (await migrator.query<{name:string}>('SELECT name FROM migrations.applied ORDER BY name DESC LIMIT 1')).rows[0]?.name;
    if(current !== name) throw new Error('Rollback migration order changed');
    await migrate(migrator,migrationDirectory,'down');
  }
  return removed.reverse();
}
export async function createTestDatabase() {
  const url = isolatedTestUrl().toString();
  if (!url || !/^\/acolira_test(?:_[a-z0-9]+)?$/.test(new URL(url).pathname)) throw new Error('Dedicated TEST_DATABASE_ADMIN_URL with database acolira_test[_suffix] required');
  const admin = new pg.Pool({connectionString:url});
  let migrator: pg.Pool | undefined;
  let runtime: pg.Pool | undefined;
  try {
    const version = Number((await admin.query('SHOW server_version_num')).rows[0].server_version_num);
    if (version < 170000 || version >= 180000) throw new Error('PostgreSQL 17 required');
    await assertDisposableCluster(admin);
    const password = randomUUID();
    for (const role of ['acolira_migrator','acolira_app']) {
      await admin.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$`);
      await admin.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
    }
    const name = new URL(url).pathname.slice(1);
    await admin.query(`REVOKE ALL ON DATABASE "${name}" FROM PUBLIC`);
    await admin.query(`GRANT CONNECT,CREATE ON DATABASE "${name}" TO acolira_migrator`);
    await admin.query(`GRANT CONNECT ON DATABASE "${name}" TO acolira_app`);
    await admin.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    const asRole = (role: string, max: number) => { const u=new URL(url); u.username=role; u.password=password; return new pg.Pool({connectionString:u.toString(),max}); };
    migrator = asRole('acolira_migrator',2);
    runtime = asRole('acolira_app',4);
    await migrate(migrator,migrationDirectory,'up');
    verifiedMigrators.add(migrator);
    return testDatabase(admin, migrator, runtime);
  } catch (error) {
    await Promise.allSettled([admin.end(),migrator?.end(),runtime?.end()]);
    throw error;
  }
}
function testDatabase(admin: pg.Pool, migrator: pg.Pool, runtime: pg.Pool) {
  return { admin,migrator,runtime, async close() {
    verifiedMigrators.delete(migrator);
    try {
      await assertDisposableCluster(admin);
      if((await admin.query("SELECT to_regclass('app.care_goals') AS tbl")).rows[0].tbl){
        await admin.query('TRUNCATE app.care_goal_observations,app.care_goals');
        await admin.query('DROP TRIGGER IF EXISTS required_emotional_record_context ON app.emotional_records');
        await admin.query('UPDATE app.emotional_records SET context_tags=ARRAY[]::text[],context_analysis_allowed=false');
      }
      // This helper already requires a dedicated acolira_test database. Remove
      // only synthetic execution fixtures so 0013's production rollback guard
      // remains strict: it must never discard patient executions implicitly.
      if((await admin.query("SELECT to_regclass('app.tool_sessions') AS table_name")).rows[0].table_name){
        await admin.query('TRUNCATE app.tool_answers,app.tool_session_mutations,app.tool_feedback,app.tool_artifact_versions,app.tool_artifacts,app.tool_sessions,app.patient_tool_assignments');
      }
      if((await admin.query("SELECT to_regclass('app.sync_operations') AS tbl")).rows[0].tbl){
        await admin.query('TRUNCATE app.sync_operations');
        await admin.query('UPDATE app.emotional_records SET client_generated_id=NULL');
        await admin.query('UPDATE app.session_items SET client_generated_id=NULL');
      }
      // Neutralize synthetic internal-plan fixtures before testing migration rollback guards.
      await admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='TRIAL'),status='EXPIRED' WHERE plan_id IN (SELECT id FROM app.plans WHERE code IN ('GUEST','BETA'))");
      if((await admin.query("SELECT to_regclass('auth_private.account_closures') AS tbl")).rows[0].tbl)await admin.query('TRUNCATE auth_private.account_closures,auth_private.account_outbox');
      if((await admin.query("SELECT to_regclass('billing_private.recovery_jobs') AS tbl")).rows[0].tbl)await admin.query('TRUNCATE billing_private.recovery_jobs');
      if((await admin.query("SELECT to_regclass('care_private.mail_outbox') AS tbl")).rows[0].tbl)await admin.query('TRUNCATE care_private.mail_outbox');
      if((await admin.query("SELECT to_regclass('care_private.storage_cleanup') AS tbl")).rows[0].tbl)await admin.query('TRUNCATE care_private.storage_cleanup');
      if((await admin.query("SELECT to_regclass('care_private.worker_heartbeats') AS tbl")).rows[0].tbl)await admin.query('TRUNCATE care_private.worker_heartbeats');
      // Remove synthetic AAC fixtures only in the guarded disposable test database.
      // Keep the production 0047 rollback refusal intact.
      await admin.query("DELETE FROM app.session_items WHERE audio_storage_key LIKE 'session-audio/%.m4a'");
      await migrator.query('DROP TABLE IF EXISTS app.rls_probe');
      while ((await migrator.query('SELECT name FROM migrations.applied')).rowCount) await migrate(migrator,migrationDirectory,'down');
    } finally { await Promise.all([admin.end(),migrator.end(),runtime.end()]); }
  } };
}
