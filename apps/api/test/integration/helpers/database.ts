import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrate } from '../../../src/infrastructure/database/migrate.js';

export const migrationDirectory = fileURLToPath(new URL('../../../migrations',import.meta.url));
export function isolatedTestUrl() {
  const value=process.env.TEST_DATABASE_ADMIN_URL;
  if(!value)throw new Error('Dedicated TEST_DATABASE_ADMIN_URL required');
  const url=new URL(value);
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!/^\/acolira_test(?:_[a-z0-9]+)?$/.test(url.pathname))throw new Error('Dedicated local acolira_test database required');
  return url;
}
export async function rollbackThroughMigration(migrator: pg.Pool, target: string) {
  isolatedTestUrl();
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
  const version = Number((await admin.query('SHOW server_version_num')).rows[0].server_version_num);
  if (version < 170000 || version >= 180000) throw new Error('PostgreSQL 17 required');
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
  const migrator = asRole('acolira_migrator',2);
  const runtime = asRole('acolira_app',4);
  await migrate(migrator,migrationDirectory,'up');
  return { admin,migrator,runtime, async close() {
    try {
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
