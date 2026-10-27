import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
import {verifiedBackup,assertBackupIdentity} from '../../scripts/verified-backup.js';
import {v7} from 'uuid';
import {createTestDatabase} from './helpers/database.js';
let db:Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async()=>{
 const url=new URL(process.env.TEST_DATABASE_ADMIN_URL??'http://invalid');
 if(url.hostname!=='127.0.0.1'||url.port!=='55973'||url.pathname!=='/acolira_test_push')throw Error('Isolated push cluster required');
 db=await createTestDatabase();
});
afterAll(async()=>{await db?.close();});
it('backs up all accounts with an administrative identity and verifies every restored table',async()=>{
 const id=v7();await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PSYCHOLOGIST','Synthetic backup',now())",[id,id+'@example.test']);
 await db.admin.query("INSERT INTO auth_private.notification_preferences(user_id,kind,enabled) VALUES($1,'GOAL_CHECKIN',false)",[id]);
 const directory=await mkdtemp(join(tmpdir(),'acolira-push-backup-validation-'));
 const restoredName='acolira_restore_'+Date.now();
 await db.admin.query('CREATE DATABASE "'+restoredName+'"');
 let restored:pg.Pool|undefined;
 try{
  const other=v7();await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PATIENT','Synthetic second account',now())",[other,other+'@example.test']);
  await db.admin.query('CREATE TABLE public.backup_rls_probe (account_id uuid PRIMARY KEY, value text NOT NULL)');
  await db.admin.query('ALTER TABLE public.backup_rls_probe ENABLE ROW LEVEL SECURITY');
  await db.admin.query('ALTER TABLE public.backup_rls_probe FORCE ROW LEVEL SECURITY');
  await db.admin.query('CREATE POLICY deny_all ON public.backup_rls_probe USING(false)');
  await db.admin.query("INSERT INTO public.backup_rls_probe VALUES($1,'synthetic one'),($2,'synthetic two')",[id,other]);
  const source='postgresql://postgres@127.0.0.1:55973/acolira_test_push';
  const destination='postgresql://postgres@127.0.0.1:55973/'+restoredName;
  const result=await verifiedBackup(source,destination,directory);
  expect(result.restoreVerified).toBe(true);expect(result.tableCount).toBeGreaterThan(50);
  const manifest=JSON.parse(await readFile(join(directory,'verification.json'),'utf8'));
  expect(manifest.tables['public.backup_rls_probe'].count).toBe(2);
  restored=new pg.Pool({host:'127.0.0.1',port:55973,database:restoredName,user:'postgres'});
  expect((await restored.query('SELECT count(*)::int AS n FROM app.users WHERE id=ANY($1)',[[id,other]])).rows[0].n).toBe(2);
  const history=(await restored.query("SELECT name FROM migrations.applied WHERE name = '0043_emotion_catalog_expansion.up.sql' OR name LIKE '0044%' OR name LIKE '0045%' ORDER BY name")).rows.map(r=>r.name);
  expect(history).toEqual(['0043_emotion_catalog_expansion.up.sql','0044_generic_push_notifications.up.sql','0045_professional_notifications.up.sql']);
  expect((await restored.query('SELECT count(*)::int AS n FROM app.emotion_variants WHERE is_active')).rows[0].n).toBe(82);
  expect((await restored.query('SELECT count(*)::int AS n FROM app.emotions WHERE is_active')).rows[0].n).toBe(12);
  const policies=(await restored.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid IN ('auth_private.push_outbox'::regclass,'auth_private.professional_push_outbox'::regclass,'auth_private.notification_preferences'::regclass,'auth_private.professional_notifications'::regclass)")).rows;
  expect(policies).toHaveLength(4);expect(policies.every(r=>r.relrowsecurity&&r.relforcerowsecurity)).toBe(true);
  expect((await restored.query('SELECT enabled FROM auth_private.notification_preferences WHERE user_id=$1',[id])).rows[0].enabled).toBe(false);
  expect((await restored.query("SELECT has_table_privilege('acolira_app','auth_private.professional_notifications','SELECT') AS allowed")).rows[0].allowed).toBe(false);
 }finally{await restored?.end();await db.admin.query('DROP TABLE IF EXISTS public.backup_rls_probe');await db.admin.query('DROP DATABASE "'+restoredName+'"');}
},60000);

it('rejects migration and runtime identities for full backups',async()=>{
 for(const pool of [db.migrator,db.runtime]){const client=await pool.connect();try{await expect(assertBackupIdentity(client)).rejects.toThrow('DEDICATED_BACKUP_ADMIN_REQUIRED');}finally{client.release();}}
});
