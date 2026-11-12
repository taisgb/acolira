import {beforeAll,afterAll,beforeEach,describe,it,expect,vi} from 'vitest';

import {v7} from 'uuid';
import {createHash,randomBytes} from 'node:crypto';
import {createTestDatabase,rollbackThroughMigration,migrationDirectory} from './helpers/database.js';
import {migrate} from '../../src/infrastructure/database/migrate.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {PushDeviceService} from '../../src/modules/push-devices/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {PushWorker} from '../../src/modules/notifications/worker.js';
import {ProfessionalNotificationService} from '../../src/modules/notifications/service.js';
import {assertDatabaseSecurity,assertDatabaseSecurityInvariants} from '../../src/infrastructure/database/security.js';
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>;
async function fixture(){
 const patient=v7(),professional=v7(),session=v7(),installation=v7(),relationship=v7();
 await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PATIENT','Synthetic',now()),($3,$4,'PSYCHOLOGIST','Synthetic',now())",[patient,patient+'@example.test',professional,professional+'@example.test']);
 await db.admin.query("INSERT INTO app.sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[session,professional]);
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED'),status='ACTIVE',amount=14990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[professional]);
 await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,patient_id,psychologist_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[relationship,patient,professional]);
 await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[professional]);
 const identity={userId:professional,role:'PSYCHOLOGIST' as const,sessionId:session};
 const devices=new PushDeviceService(db.runtime,crypto);
 await devices.register(identity,session,{installationId:installation,platform:'ANDROID',provider:'EXPO',token:'ExpoPushToken['+professional.replaceAll('-','')+']',appVersion:'test'});
 const preferences=()=>withIdentity(db.runtime,identity,c=>c.query('SELECT * FROM auth_api.notification_preferences()'));
 const preference=(kind:string,enabled:boolean)=>withIdentity(db.runtime,identity,c=>c.query('SELECT auth_api.set_notification_preference($1,$2) AS ok',[kind,enabled]));
 const list=()=>withIdentity(db.runtime,identity,c=>c.query('SELECT * FROM auth_api.list_professional_notifications(NULL,NULL)'));
 const checkin=async()=>{
  const id=v7(),observation=v7();
  await db.admin.query("INSERT INTO app.care_goals(id,patient_id,psychologist_id,relationship_id,definition_encrypted,status,accepted_at) VALUES($1,$2,$3,$4,'{}','ACTIVE',now())",[id,patient,professional,relationship]);
  await db.admin.query("INSERT INTO app.care_goal_observations(id,goal_id,value_encrypted,checkin_date) VALUES($1,$2,'{}',CURRENT_DATE)",[observation,id]);
  return {id,observation};
 };
 const accept=async()=>{
  const id=v7();
  await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[id,professional,patient+'@example.test',createHash('sha256').update(id).digest('hex')]);
  await db.admin.query("UPDATE app.invitations SET status='ACCEPTED',accepted_at=now() WHERE id=$1",[id]);
  return id;
 };
 const complete=async()=>{
  const version=(await db.admin.query("SELECT id FROM app.tool_versions WHERE status='PUBLISHED' AND definition->>'category'='THERAPEUTIC' LIMIT 1")).rows[0].id;
  const assignment=v7(),execution=v7();
  await withIdentity(db.admin,identity,c=>c.query("INSERT INTO app.patient_tool_assignments(id,patient_id,psychologist_id,relationship_id,tool_version_id,config_encrypted,idempotency_key,request_encrypted) VALUES($1,$2,$3,$4,$5,'{}',$6,'{}')",[assignment,patient,professional,relationship,version,v7()]));
  await withIdentity(db.admin,{userId:patient,role:'PATIENT'},async c=>{
   await c.query("INSERT INTO app.tool_sessions(id,patient_id,assignment_id,tool_version_id,config_snapshot_encrypted,idempotency_key,request_encrypted) VALUES($1,$2,$3,$4,'{}',$5,'{}')",[execution,patient,assignment,version,v7()]);
   await c.query("UPDATE app.tool_sessions SET status='COMPLETED',completed_at=now(),revision=revision+1 WHERE id=$1",[execution]);
  });
  return execution;
 };
 return {patient,professional,session,installation,relationship,identity,devices,preferences,preference,list,checkin,accept,complete};
}
async function claim(){
 return withIdentity(db.runtime,{userId:v7(),role:'ADMIN'},c=>c.query('SELECT * FROM auth_api.claim_professional_push_notification()'));
}
describe.sequential('professional notifications through migration runner (isolated only)',()=>{
 beforeAll(async()=>{

  db=await createTestDatabase();
  const applied=await db.migrator.query("SELECT name FROM migrations.applied WHERE name LIKE '0044_%' OR name LIKE '0045_%' ORDER BY name DESC LIMIT 2");
  expect(applied.rows.map(r=>r.name)).toEqual(['0045_professional_notifications.up.sql','0044_generic_push_notifications.up.sql']);
 });
 beforeEach(async()=>{await db.admin.query('TRUNCATE auth_private.professional_push_outbox,auth_private.professional_notifications');});
 afterAll(async()=>{await db?.close();});
 it('defaults all categories off and denies direct access',async()=>{
  await assertDatabaseSecurity(db.runtime);
  const f=await fixture();expect((await f.preferences()).rows).toHaveLength(3);expect((await f.preferences()).rows.every(r=>r.enabled===false)).toBe(true);
  await f.checkin();expect((await f.list()).rowCount).toBe(0);
  for(const name of ['notification_preferences','professional_notifications','professional_push_outbox'])await expect(db.runtime.query('SELECT * FROM auth_private.'+name)).rejects.toMatchObject({code:'42501'});
  const patient=await withIdentity(db.runtime,{userId:f.patient,role:'PATIENT'},c=>c.query("SELECT auth_api.set_notification_preference('GOAL_CHECKIN',true) AS ok"));
  expect(patient.rows[0].ok).toBe(false);
 });
 it.each(['LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN'])('queues only the configured %s category',async kind=>{
  const f=await fixture();await f.preference(kind,true);
  await f.checkin();await f.accept();await f.complete();
  const list=await f.list();expect(list.rows.map(r=>r.kind)).toEqual([kind]);
  expect(Object.keys(list.rows[0]).sort()).toEqual(['created_at','id','kind','read_at']);
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  const job=(await claim()).rows[0];expect(job.user_id).toBe(f.professional);expect(job.token_encrypted).toBeTruthy();
 });
 it('coalesces check-ins by relationship/hour without creating extra deliveries',async()=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();await f.checkin();
  expect((await f.list()).rowCount).toBe(1);
  expect((await db.admin.query('SELECT count(*)::int AS n FROM auth_private.professional_push_outbox')).rows[0].n).toBe(1);
  expect((await claim()).rowCount).toBe(0); // Five-minute consolidation window.
 });
 it('isolates inbox and read markers between professionals and patients',async()=>{
  const owner=await fixture(),other=await fixture();await owner.preference('GOAL_CHECKIN',true);await owner.checkin();const id=(await owner.list()).rows[0].id;
  expect((await other.list()).rowCount).toBe(0);
  for(const identity of [other.identity,{userId:owner.patient,role:'PATIENT' as const}]){
   const result=await withIdentity(db.runtime,identity,c=>c.query('SELECT auth_api.read_professional_notification($1) AS ok',[id]));
   expect(result.rows[0].ok).toBe(false);
  }
  expect((await withIdentity(db.runtime,owner.identity,c=>c.query('SELECT auth_api.read_professional_notification($1) AS ok',[id]))).rows[0].ok).toBe(true);
 });
 it.each(['link','plan','session','optout','account','device'])('revalidates %s before delivery',async reason=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();
  if(reason==='link')await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE id=$1",[f.relationship]);
  if(reason==='plan')await db.admin.query("UPDATE app.subscriptions SET status='EXPIRED',current_period_start=now()-interval '31 days',current_period_end=now()-interval '1 day' WHERE psychologist_id=$1",[f.professional]);
  if(reason==='session')await db.admin.query('UPDATE app.sessions SET revoked_at=now() WHERE id=$1',[f.session]);
  if(reason==='optout'){await f.preference('GOAL_CHECKIN',false);await f.preference('GOAL_CHECKIN',true);}
  if(reason==='account')await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[f.professional]);
  if(reason==='device')await f.devices.revoke(f.identity,f.session,f.installation);
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  expect((await claim()).rowCount).toBe(0);
 });
 it('polls tickets and revokes an invalid token without exposing it',async()=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  const job=(await claim()).rows[0];await db.runtime.query("SELECT auth_api.finish_professional_push_notification($1,'TICKET','receipt')",[job.id]);
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  expect((await claim()).rows[0].ticket).toBe('receipt');
  await db.runtime.query("SELECT auth_api.finish_professional_push_notification($1,'INVALID_DEVICE',NULL)",[job.id]);
  expect((await db.admin.query('SELECT revoked_at FROM auth_private.push_devices WHERE installation_id=$1',[f.installation])).rows[0].revoked_at).not.toBeNull();
 });
 it('uses the shared worker with encrypted tokens and the professional route',async()=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  const send=vi.fn(async()=>({status:'TICKET' as const,ticket:'safe-ticket'}));
  const worker=new PushWorker(db.runtime,crypto,{send,receipt:async()=>({status:'DELIVERED'})},'PSYCHOLOGIST');
  await worker.assertReady();expect(await worker.runOne()).toBe('OK');
  expect(send).toHaveBeenCalledWith('ExpoPushToken['+f.professional.replaceAll('-','')+']','PSYCHOLOGIST');
  const service=new ProfessionalNotificationService(db.runtime);
  const feed=await service.list(f.identity);expect(feed.items).toHaveLength(1);
  expect(JSON.stringify(feed)).not.toContain(f.patient);expect(JSON.stringify(feed)).not.toContain(f.relationship);
  await expect(service.preferences({userId:f.patient,role:'PATIENT'})).rejects.toMatchObject({statusCode:403});
 });
 it('does not send a second push when an already delivered group receives another check-in',async()=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  const send=vi.fn(async()=>({status:'TICKET' as const,ticket:'receipt'}));
  const worker=new PushWorker(db.runtime,crypto,{send,receipt:async()=>({status:'DELIVERED'})},'PSYCHOLOGIST');
  await worker.runOne();await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');await worker.runOne();
  await f.checkin();await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');await worker.runOne();
  expect(send).toHaveBeenCalledTimes(1);expect((await f.list()).rowCount).toBe(1);
 });
 it('allows only one concurrent worker to claim a group',async()=>{
  const f=await fixture();await f.preference('GOAL_CHECKIN',true);await f.checkin();
  await db.admin.query('UPDATE auth_private.professional_push_outbox SET available_at=now()');
  const first=await db.runtime.connect(),second=await db.runtime.connect();
  try{
   await first.query('BEGIN');await second.query('BEGIN');
   expect((await first.query('SELECT * FROM auth_api.claim_professional_push_notification()')).rowCount).toBe(1);
   expect((await second.query('SELECT * FROM auth_api.claim_professional_push_notification()')).rowCount).toBe(0);
  }finally{await first.query('ROLLBACK');await second.query('ROLLBACK');first.release();second.release();}
 });
 it('rolls back 0045 through the runner without changing clinical rows or the existing security contract',async()=>{
  const before=(await db.admin.query('SELECT count(*)::int AS n FROM app.care_goal_observations')).rows[0].n;
  const removed=await rollbackThroughMigration(db.migrator,'0045_professional_notifications.up.sql');
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.care_goal_observations')).rows[0].n).toBe(before);
  expect((await db.admin.query("SELECT to_regclass('auth_private.professional_notifications') AS table_name")).rows[0].table_name).toBeNull();
  // No ponto intermediário valem só as invariantes independentes de versão; assertDatabaseSecurity (schema atual) vale após reaplicar.
  try{await assertDatabaseSecurityInvariants(db.runtime);}
  finally{await migrate(db.migrator,migrationDirectory,'up',removed);}
  await assertDatabaseSecurity(db.runtime);
 });
});

