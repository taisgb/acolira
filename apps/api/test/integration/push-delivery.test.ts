import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {randomBytes,createHash} from 'node:crypto';
import {v7} from 'uuid';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {createTestDatabase} from './helpers/database.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {PushDeviceService} from '../../src/modules/push-devices/service.js';
import {PushWorker} from '../../src/modules/notifications/worker.js';
import {assertDatabaseSecurity} from '../../src/infrastructure/database/security.js';
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>;
async function fixture(){
 const patient=v7(),professional=v7(),session=v7(),installation=v7(),relationship=v7();
 await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PATIENT','Synthetic',now()),($3,$4,'PSYCHOLOGIST','Synthetic',now())",[patient,patient+'@example.test',professional,professional+'@example.test']);
 await db.admin.query("INSERT INTO app.sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[session,patient]);
 await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,patient_id,psychologist_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[relationship,patient,professional]);
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED'),status='ACTIVE',amount=14990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[professional]);
 await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[professional]);
 // 0054: o push do paciente exige opt-in explícito por tipo (require_patient_push_opt_in); sem isso nenhum job é enfileirado.
 await db.admin.query("INSERT INTO auth_private.notification_preferences(user_id,kind,enabled) SELECT $1,k,true FROM unnest(ARRAY['GOAL','ACTIVITY','INVITATION']) k",[patient]);
 const token='ExpoPushToken['+patient.replaceAll('-','')+']';
 const identity={userId:patient,role:'PATIENT' as const};
 const devices=new PushDeviceService(db.runtime,crypto);
 await devices.register(identity,session,{installationId:installation,platform:'ANDROID',provider:'EXPO',token,appVersion:'test'});
 const goal=async()=>{const id=v7();await db.admin.query("INSERT INTO app.care_goals(id,patient_id,psychologist_id,relationship_id,definition_encrypted) VALUES($1,$2,$3,$4,'{}')",[id,patient,professional,relationship]);return id;};
 return {patient,professional,session,installation,relationship,goal,token,devices,identity};
}
function worker(){const send=vi.fn(async()=>({status:'TICKET' as const,ticket:'test-receipt'})),receipt=vi.fn(async()=>({status:'DELIVERED' as const}));return {send,receipt,worker:new PushWorker(db.runtime,crypto,{send,receipt})};}
describe.sequential('push queue security on isolated PostgreSQL',()=>{
 beforeAll(async()=>{db=await createTestDatabase();});
 beforeEach(async()=>{await db.admin.query('TRUNCATE auth_private.push_outbox');});
 afterAll(async()=>{await db?.close();});
 it('passes runtime security and denies direct queue/token access',async()=>{
  await assertDatabaseSecurity(db.runtime);
  await expect(db.runtime.query('SELECT * FROM auth_private.push_outbox')).rejects.toMatchObject({code:'42501'});
  await expect(db.runtime.query('SELECT * FROM auth_private.push_devices')).rejects.toMatchObject({code:'42501'});
 });
 it('queues committed goals once and polls receipts without resending',async()=>{
  const f=await fixture();await f.goal();const w=worker();await w.worker.assertReady();expect(await w.worker.runOne()).toBe('OK');expect(w.send).toHaveBeenCalledWith(f.token);
  expect(await w.worker.runOne()).toBe('IDLE');await db.admin.query('UPDATE auth_private.push_outbox SET available_at=now()');await w.worker.runOne();expect(w.receipt).toHaveBeenCalledWith('test-receipt');expect(w.send).toHaveBeenCalledTimes(1);
 });
 it.each(['logout','withdraw','reassign','expired','blocked','optout','plan','session_expired'])('does not deliver after %s',async(reason)=>{
  const f=await fixture();await f.goal();
  if(reason==='plan')await db.admin.query("UPDATE app.subscriptions SET status='EXPIRED',current_period_start=now()-interval '31 days',current_period_end=now()-interval '1 day' WHERE psychologist_id=$1",[f.professional]);
  if(reason==='session_expired')await db.admin.query("UPDATE app.sessions SET created_at=now()-interval '2 days',expires_at=now()-interval '1 second' WHERE id=$1",[f.session]);
  if(reason==='logout')await db.admin.query('UPDATE app.sessions SET revoked_at=now() WHERE id=$1',[f.session]);
  if(reason==='withdraw')await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE id=$1",[f.relationship]);
  if(reason==='reassign')await db.admin.query('UPDATE auth_private.push_devices SET token_hash=$1 WHERE installation_id=$2',['f'.repeat(64),f.installation]);
  if(reason==='blocked')await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[f.patient]);
  if(reason==='optout')await f.devices.revoke(f.identity,f.session,f.installation);
  if(reason==='expired')await db.admin.query("UPDATE auth_private.push_outbox SET expires_at=now()-interval '1 second'");
  const w=worker();await w.worker.runOne();expect(w.send).not.toHaveBeenCalled();
 });
 it('revokes only the matching device when provider marks it unregistered',async()=>{
  const f=await fixture();await f.goal();const w=new PushWorker(db.runtime,crypto,{send:async()=>({status:'INVALID_DEVICE'}),receipt:async()=>({status:'INVALID_DEVICE'})});await w.runOne();
  expect((await db.admin.query('SELECT revoked_at FROM auth_private.push_devices WHERE installation_id=$1',[f.installation])).rows[0].revoked_at).not.toBeNull();
 });
 it('creates no push for an invitation without a verified registered recipient',async()=>{
  const f=await fixture();for(const email of ['unknown@example.test',f.patient+'@example.test'])await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[v7(),f.professional,email,createHash('sha256').update(v7()).digest('hex')]);
  expect((await db.admin.query('SELECT count(*)::int AS n FROM auth_private.push_outbox')).rows[0].n).toBe(1);
  const w=worker();await w.worker.runOne();expect(w.send).toHaveBeenCalledWith(f.token);
 });
 it('suppresses invitations after the professional plan expires',async()=>{
  const f=await fixture();
  await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[v7(),f.professional,f.patient+'@example.test',createHash('sha256').update(v7()).digest('hex')]);
  await db.admin.query("UPDATE app.subscriptions SET status='EXPIRED',current_period_start=now()-interval '31 days',current_period_end=now()-interval '1 day' WHERE psychologist_id=$1",[f.professional]);
  const w=worker();await w.worker.runOne();expect(w.send).not.toHaveBeenCalled();
 });
 it.each([false,true])('queues new activities and respects cancellation=%s',async(cancelled)=>{
  const f=await fixture();const version=(await db.admin.query("SELECT id FROM app.tool_versions WHERE status='PUBLISHED' AND definition->>'category'='THERAPEUTIC' LIMIT 1")).rows[0]?.id;expect(version).toBeTruthy();
  const id=v7();await withIdentity(db.admin,{userId:f.professional,role:'PSYCHOLOGIST'},c=>c.query("INSERT INTO app.patient_tool_assignments(id,patient_id,psychologist_id,relationship_id,tool_version_id,config_encrypted,idempotency_key,request_encrypted) VALUES($1,$2,$3,$4,$5,'{}',$6,'{}')",[id,f.patient,f.professional,f.relationship,version,v7()]));
  expect((await db.admin.query("SELECT kind FROM auth_private.push_outbox")).rows[0]?.kind).toBe('ACTIVITY');
  if(cancelled)await withIdentity(db.admin,{userId:f.professional,role:'PSYCHOLOGIST'},c=>c.query("UPDATE app.patient_tool_assignments SET status='CANCELLED' WHERE id=$1",[id]));const w=worker();await w.worker.runOne();if(cancelled)expect(w.send).not.toHaveBeenCalled();else expect(w.send).toHaveBeenCalledWith(f.token);
 });
 it('does not queue rolled back goals',async()=>{
  const f=await fixture();const c=await db.admin.connect();try{await c.query('BEGIN');await c.query("INSERT INTO app.care_goals(id,patient_id,psychologist_id,relationship_id,definition_encrypted) VALUES($1,$2,$3,$4,'{}')",[v7(),f.patient,f.professional,f.relationship]);await c.query('ROLLBACK');}finally{c.release();}
  expect((await db.admin.query('SELECT count(*)::int AS n FROM auth_private.push_outbox')).rows[0].n).toBe(0);
 });
});
