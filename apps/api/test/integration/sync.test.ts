import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {migrate} from '../../src/infrastructure/database/migrate.js';
import {migrationDirectory} from './helpers/database.js';
import type {PrivateStorage} from '../../src/infrastructure/storage/service.js';
import type {Identity} from '../../src/security/authentication.js';
import {wav} from '../helpers/audio.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Storage implements PrivateStorage {
 objects=new Map<string,Buffer>();calls=0;fail=false;
 async put(k:string,b:Buffer){if(this.fail)throw Error('storage failure');this.calls++;this.objects.set(k,Buffer.from(b));}
 async remove(k:string){this.objects.delete(k);}
 async download(k:string){return `https://private.example/${k}?expires=60`;}
}
const storage=new Storage();
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,items:SessionItemService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;token:string;identity:Identity};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});items=new SessionItemService(db.runtime,crypto,storage);});
beforeEach(async()=>{storage.fail=false;app=await buildApp(config,{auth,care,sessionItems:items,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<User>{const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Sync fixture'});const id=(await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1 RETURNING id',[email])).rows[0].id as string;return {id,identity:{userId:id,role},token:(await auth.login(email,password)).accessToken};}
const req=(u:User,method:'GET'|'POST'|'PATCH'|'PUT'|'DELETE',url:string,payload?:object)=>app.inject({method,url,headers:{authorization:`Bearer ${u.token}`},...(payload?{payload}:{})});
const emotion='01996c00-0000-7000-8000-000000000001';
const recordInput=()=>({clientGeneratedId:v7(),operationId:v7(),emotionId:emotion,intensity:4,occurredAt:'2026-01-01T09:20:00-03:00',context:'PRIVATE-OFFLINE-CONTENT'});
const textInput=()=>({clientGeneratedId:v7(),operationId:v7(),content:'PRIVATE-SESSION-TEXT',authoredAt:'2026-01-01T09:20:00-03:00'});
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[id,psych.id,patient.id]);return id;}
async function plan(psych:User,code:string){await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2),status=CASE WHEN $2='GUEST' THEN 'GUEST' ELSE 'ACTIVE' END,amount=CASE WHEN $2='GUEST' THEN 0 ELSE 8990 END,billing_cycle=CASE WHEN $2='GUEST' THEN NULL ELSE 'MONTHLY' END,current_period_start=CASE WHEN $2='GUEST' THEN NULL ELSE now() END,current_period_end=CASE WHEN $2='GUEST' THEN NULL ELSE now()+interval '1 month' END WHERE psychologist_id=$1",[psych.id,code]);}
const audio=(u:User,input:ReturnType<typeof textInput>,bytes=wav(1))=>app.inject({method:'POST',url:'/api/v1/session-items/audio?'+new URLSearchParams({clientGeneratedId:input.clientGeneratedId,operationId:input.operationId,authoredAt:input.authoredAt}),headers:{authorization:`Bearer ${u.token}`,'content-type':'audio/wav'},payload:bytes});

describe.sequential('offline ingestion with transactional receipts and real RLS',()=>{
 it.each(['records','text'] as const)('creates %s exactly once under concurrent retries and a new operation ID',async kind=>{
  const a=await user(),input=kind==='records'?recordInput():textInput(),url=kind==='records'?'/api/v1/emotional-records':'/api/v1/session-items';
  const responses=await Promise.all(Array.from({length:4},()=>req(a,'POST',url,input)));for(const r of responses)expect(r.statusCode,r.body).toBe(201);
  const ids=responses.map(r=>r.json().id);expect(new Set(ids).size).toBe(1);expect(responses[0]!.json().version).toBe(1);
  const retry=await req(a,'POST',url,{...input,operationId:v7()});expect(retry.statusCode,retry.body).toBe(201);expect(retry.json().id).toBe(ids[0]);
  const table=kind==='records'?'emotional_records':'session_items';expect((await db.admin.query(`SELECT id FROM app.${table} WHERE patient_id=$1 AND client_generated_id=$2`,[a.id,input.clientGeneratedId])).rowCount).toBe(1);
 });
 it.each(['records','text'] as const)('rejects incompatible %s payload without overwriting or persisting plaintext',async kind=>{
  const a=await user(),input=kind==='records'?recordInput():textInput(),url=kind==='records'?'/api/v1/emotional-records':'/api/v1/session-items';
  const first=await req(a,'POST',url,input);expect(first.statusCode,first.body).toBe(201);
  const changed=kind==='records'?{...input,intensity:1}:{...input,content:'replacement'};
  for(const operationId of [input.operationId,v7()]){const r=await req(a,'POST',url,{...changed,operationId});expect(r.statusCode).toBe(409);expect(r.json().code).toBe('IDEMPOTENCY_CONFLICT');}
  const receipt=await db.admin.query('SELECT * FROM app.sync_operations WHERE patient_id=$1',[a.id]);expect(JSON.stringify(receipt.rows)).not.toMatch(/PRIVATE-OFFLINE-CONTENT|PRIVATE-SESSION-TEXT|replacement/);
  expect((await req(a,'GET',url+'/'+first.json().id)).json()).toMatchObject(kind==='records'?{intensity:4}:{content:'PRIVATE-SESSION-TEXT'});
 });
 it('preserves device time, uses server creation time and canonicalizes timezone offsets',async()=>{
  const a=await user(),input=recordInput(),before=Date.now(),r=await req(a,'POST','/api/v1/emotional-records',input);expect(r.statusCode,r.body).toBe(201);
  expect(r.json().occurredAt).toBe('2026-01-01T12:20:00.000Z');expect(Date.parse(r.json().createdAt)).toBeGreaterThanOrEqual(before-1000);expect(Date.parse(r.json().createdAt)).toBeLessThanOrEqual(Date.now());
  const retry=await req(a,'POST','/api/v1/emotional-records',{...input,occurredAt:'2026-01-01T12:20:00.000Z'});expect(retry.json()).toEqual(r.json());
  const note=await req(a,'POST','/api/v1/session-items',textInput());expect(note.json().authoredAt).toBe('2026-01-01T12:20:00.000Z');expect(Date.parse(note.json().createdAt)).toBeGreaterThan(before-1000);
 });
 it.each(['records','text'] as const)('uses optimistic concurrency and idempotent updates/deletes for %s',async kind=>{
  const a=await user(),input=kind==='records'?recordInput():textInput(),url=kind==='records'?'/api/v1/emotional-records':'/api/v1/session-items';const created=await req(a,'POST',url,input),id=created.json().id;
  const patch={...(kind==='records'?{intensity:2}:{content:'edited'}),expectedVersion:1,operationId:v7()};
  const competing={...patch,operationId:v7()};
  const concurrent=await Promise.all([req(a,'PATCH',url+'/'+id,patch),req(a,'PATCH',url+'/'+id,competing)]);expect(concurrent.map(r=>r.statusCode).sort()).toEqual([200,409]);
  const winner=concurrent[0]!.statusCode===200?patch:competing;
  const retry=await req(a,'PATCH',url+'/'+id,winner);expect(retry.statusCode,retry.body).toBe(200);expect(retry.json().version).toBe(2);
  const original=await req(a,'POST',url,input);expect(original.statusCode,original.body).toBe(201);expect(original.json().version).toBe(2);
  expect(concurrent.find(r=>r.statusCode===409)!.json().code).toBe('VERSION_CONFLICT');
  const missing=await req(a,'PATCH',url+'/'+id,kind==='records'?{intensity:3}:{content:'missing version'});expect(missing.json().code).toBe('EXPECTED_VERSION_REQUIRED');
  const stale=await req(a,'DELETE',url+'/'+id+'?expectedVersion=1');expect(stale.json().code).toBe('VERSION_CONFLICT');
  const deletion=url+'/'+id+'?expectedVersion=2&operationId='+v7();expect((await req(a,'DELETE',deletion)).statusCode).toBe(204);expect((await req(a,'DELETE',deletion)).statusCode).toBe(204);expect((await req(a,'DELETE',url+'/'+id+'?expectedVersion=2')).statusCode).toBe(204);
  expect((await req(a,'GET',url+'/'+id)).statusCode).toBe(404);expect((await req(a,'POST',url,input)).json().code).toBe('RESOURCE_NO_LONGER_AVAILABLE');
  const table=kind==='records'?'emotional_records':'session_items';expect((await db.admin.query(`SELECT version,deleted_at FROM app.${table} WHERE id=$1`,[id])).rows[0]).toMatchObject({version:3,deleted_at:expect.any(Date)});
 });
 it('scopes IDs to owners and denies mass assignment, mutation and receipt access by other roles',async()=>{
  const a=await user(),b=await user(),psych=await user('PSYCHOLOGIST'),admin=await user(),input=recordInput();const first=await req(a,'POST','/api/v1/emotional-records',input),id=first.json().id;
  const ownB=await req(b,'POST','/api/v1/emotional-records',input);expect(ownB.statusCode,ownB.body).toBe(201);expect(ownB.json().id).not.toBe(id);
  expect((await req(b,'POST','/api/v1/emotional-records',{...input,patientId:a.id})).statusCode).toBe(400);
  await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);admin.identity={userId:admin.id,role:'ADMIN'};
  for(const denied of [b,psych,admin]){
   for(const method of ['GET','PATCH','DELETE'] as const){const r=await req(denied,method,'/api/v1/emotional-records/'+id,method==='PATCH'?{intensity:1,expectedVersion:1,operationId:v7()}:undefined);expect([401,403,404]).toContain(r.statusCode);}
   await withIdentity(db.runtime,denied.identity,async c=>{expect((await c.query('SELECT * FROM app.sync_operations WHERE patient_id=$1',[a.id])).rowCount).toBe(0);expect((await c.query('SELECT * FROM app.emotional_records WHERE id=$1',[id])).rowCount).toBe(0);});
  }
 });
 it('does not grant record access using future device time and keeps next-session notes patient-private',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST');
  const future=new Date(Date.now()+120000).toISOString();const r=await req(a,'POST','/api/v1/emotional-records',{...recordInput(),occurredAt:future}),note=await req(a,'POST','/api/v1/session-items',{...textInput(),authoredAt:future});
  const relationship=await link(psych,a);
  const url=`/api/v1/psychologist/patients/${a.id}/emotional-records/${r.json().id}`,noteUrl='/api/v1/session-items/'+note.json().id;
  expect((await req(psych,'GET',url)).statusCode).toBe(404);expect((await req(psych,'GET',noteUrl)).statusCode).toBe(403);
  await care.relationships.setConsent(a.identity,relationship,'ALL_HISTORY');expect((await req(psych,'GET',url)).statusCode).toBe(200);expect((await req(psych,'GET',noteUrl)).statusCode).toBe(403);expect((await req(other,'GET',noteUrl)).statusCode).toBe(403);
  await care.relationships.setConsent(a.identity,relationship,'NONE');expect((await req(psych,'GET',url)).statusCode).toBe(404);expect((await req(psych,'GET',noteUrl)).statusCode).toBe(403);
  const fresh=await req(a,'POST','/api/v1/session-items',{...textInput(),authoredAt:new Date().toISOString()});expect((await req(psych,'GET','/api/v1/session-items/'+fresh.json().id)).statusCode).toBe(403);
  await care.relationships.end(a.identity,relationship);expect((await req(psych,'GET','/api/v1/session-items/'+fresh.json().id)).statusCode).toBe(403);expect((await req(a,'GET','/api/v1/session-items/'+fresh.json().id)).statusCode).toBe(200);
 });
 it('keeps an old offline next-session note private even when history consent changes',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST'),relationship=await link(psych,a);const r=await req(a,'POST','/api/v1/session-items',textInput()),url='/api/v1/session-items/'+r.json().id;
  expect((await req(psych,'GET',url)).statusCode).toBe(403);await care.relationships.setConsent(a.identity,relationship,'ALL_HISTORY');expect((await req(psych,'GET',url)).statusCode).toBe(403);
 });
 it('replays accepted records after emotion deactivation and rejects new stale-catalog creations',async()=>{
  const a=await user(),input=recordInput(),first=await req(a,'POST','/api/v1/emotional-records',input);expect(first.statusCode).toBe(201);
  try{await db.admin.query('UPDATE app.emotions SET is_active=false WHERE id=$1',[emotion]);expect((await req(a,'POST','/api/v1/emotional-records',input)).json().id).toBe(first.json().id);
   const denied=await req(a,'POST','/api/v1/emotional-records',recordInput());expect(denied.statusCode).toBe(400);expect(denied.json().code).toBe('EMOTION_NOT_AVAILABLE');
  }finally{await db.admin.query('UPDATE app.emotions SET is_active=true WHERE id=$1',[emotion]);}
 });
 it('rejects mismatched variants, invalid intensity and non-emotions without recording successful receipts',async()=>{
  const a=await user(),input=recordInput(),wrongVariant='01996c00-0000-7000-8000-000000001600';
  const r=await req(a,'POST','/api/v1/emotional-records',{...input,emotionVariantId:wrongVariant});expect(r.json().code).toBe('INVALID_EMOTION_VARIANT');
  for(const patch of [{intensity:6},{emotionId:'cansaço'},{clientGeneratedId:'00000000-0000-4000-8000-000000000000'}])expect((await req(a,'POST','/api/v1/emotional-records',{...input,...patch})).statusCode).toBe(400);
  expect((await db.admin.query('SELECT * FROM app.sync_operations WHERE patient_id=$1',[a.id])).rowCount).toBe(0);
  expect((await req(a,'POST','/api/v1/emotional-records',input)).statusCode).toBe(201);
 });
 it('retains authenticated ETag revalidation without exposing the catalog to ADMIN',async()=>{
  const a=await user(),r=await req(a,'GET','/api/v1/emotions');expect(r.headers['cache-control']).toBe('private, no-cache');expect(r.body).not.toMatch(/Cansaço|cansaço/);
  const retry=await app.inject({url:'/api/v1/emotions',headers:{authorization:`Bearer ${a.token}`,'if-none-match':String(r.headers.etag)}});expect(retry.statusCode).toBe(304);
 });
 it.each(['PROFESSIONAL','ADVANCED','GUEST'])('finalizes private audio idempotently for %s and validates actual duration',async code=>{
  const a=await user(),psych=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST');await plan(psych,code);await link(psych,a);const input={...textInput(),authoredAt:new Date(Date.now()+1000).toISOString()},calls=storage.calls;
  const first=await audio(a,input,wav(60));expect(first.statusCode,first.body).toBe(201);const retry=await audio(a,input,wav(60));expect(retry.json()).toEqual(first.json());expect(storage.calls-calls).toBe(1);
  const id=first.json().id;expect((await req(psych,'POST',`/api/v1/session-items/${id}/audio-url`)).statusCode).toBe(403);expect((await req(other,'POST',`/api/v1/session-items/${id}/audio-url`)).statusCode).toBe(403);expect((await req(a,'POST',`/api/v1/session-items/${id}/audio-url`)).statusCode).toBe(200);
  expect((await audio(a,{...input,clientGeneratedId:v7(),operationId:v7()},wav(61))).json().code).toBe('AUDIO_TOO_LONG');
  expect((await audio(a,input,wav(1))).json().code).toBe('IDEMPOTENCY_CONFLICT');
  await plan(psych,'ESSENTIAL');expect((await audio(a,input,wav(60))).statusCode).toBe(201);await expect(items.audio(a.identity,wav(1),{...input,clientGeneratedId:v7(),operationId:v7()})).rejects.toMatchObject({code:'FEATURE_NOT_AVAILABLE'});
 });
 it('rejects offline audio without a current entitlement and stores no JSON/base64 blobs',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST');await plan(psych,'ESSENTIAL');await link(psych,a);const r=await audio(a,textInput());expect(r.statusCode).toBe(403);expect(r.json().code).toBe('FEATURE_NOT_AVAILABLE');
  expect((await req(a,'POST','/api/v1/session-items',textInput())).statusCode).toBe(201);
  expect((await req(a,'POST','/api/v1/session-items',{...textInput(),audio:'base64'})).statusCode).toBe(400);
 });
 it('rolls back failed storage operations and permits retry with the same IDs',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST');await plan(psych,'PROFESSIONAL');await link(psych,a);const input=textInput();storage.fail=true;
  expect((await audio(a,input)).statusCode).toBe(500);expect((await db.admin.query('SELECT * FROM app.sync_operations WHERE patient_id=$1',[a.id])).rowCount).toBe(0);storage.fail=false;expect((await audio(a,input)).statusCode).toBe(201);
 });
 it('keeps Guest commercial features equal to Advanced without changing identity, pricing or trial',async()=>{
  const features=await db.admin.query("SELECT g.feature FROM app.plan_features g JOIN app.plans gp ON gp.id=g.plan_id JOIN app.plan_features a ON a.feature=g.feature JOIN app.plans ap ON ap.id=a.plan_id WHERE gp.code='GUEST' AND ap.code='ADVANCED' AND g.enabled<>a.enabled");expect(features.rowCount).toBe(0);
  const plans=await db.admin.query("SELECT code,patient_limit,trial_days FROM app.plans ORDER BY code");expect(plans.rows).toEqual([{code:'ADVANCED',patient_limit:60,trial_days:null},{code:'BETA',patient_limit:4,trial_days:null},{code:'ESSENTIAL',patient_limit:10,trial_days:null},{code:'GUEST',patient_limit:60,trial_days:null},{code:'PROFESSIONAL',patient_limit:30,trial_days:null},{code:'TRIAL',patient_limit:4,trial_days:30}]);
 });
 it('denies runtime tampering with receipts, server timestamps, version and client IDs',async()=>{
  const a=await user(),r=await req(a,'POST','/api/v1/emotional-records',recordInput());
  for(const assignment of ['version=77','created_at=now()','client_generated_id=NULL'])await expect(withIdentity(db.runtime,a.identity,c=>c.query(`UPDATE app.emotional_records SET ${assignment} WHERE id=$1`,[r.json().id]))).rejects.toMatchObject({code:'42501'});
  await expect(withIdentity(db.runtime,a.identity,c=>c.query('DELETE FROM app.sync_operations WHERE patient_id=$1',[a.id]))).rejects.toMatchObject({code:'42501'});
 });
 it.each(['records','text'] as const)('supports clientGeneratedId without operationId for %s and enforces SQL uniqueness',async kind=>{
  const a=await user(),{operationId,...input}=kind==='records'?recordInput():textInput(),url=kind==='records'?'/api/v1/emotional-records':'/api/v1/session-items';
  const first=await req(a,'POST',url,input),retry=await req(a,'POST',url,input);expect(first.statusCode,first.body).toBe(201);expect(retry.json().id).toBe(first.json().id);
  const alias=await req(a,'POST',url,{...input,operationId});expect(alias.json().id).toBe(first.json().id);
  const table=kind==='records'?'emotional_records':'session_items',fields=kind==='records'?'emotion_id,intensity,occurred_at':'type,text_content_encrypted';
  await expect(withIdentity(db.runtime,a.identity,c=>c.query(`INSERT INTO app.${table}(id,patient_id,client_generated_id,${fields}) SELECT $1,patient_id,client_generated_id,${fields} FROM app.${table} WHERE id=$2`,[v7(),first.json().id]))).rejects.toMatchObject({code:'23505'});
 });
 it('reserves operation IDs across resources and rejects a different update payload',async()=>{
  const a=await user(),input=recordInput(),first=await req(a,'POST','/api/v1/emotional-records',input);
  const collision=await req(a,'POST','/api/v1/session-items',{...textInput(),operationId:input.operationId});expect(collision.json().code).toBe('IDEMPOTENCY_CONFLICT');
  const patch={intensity:2,expectedVersion:1,operationId:v7()},url='/api/v1/emotional-records/'+first.json().id;expect((await req(a,'PATCH',url,patch)).statusCode).toBe(200);
  expect((await req(a,'PATCH',url,{...patch,intensity:1})).json().code).toBe('IDEMPOTENCY_CONFLICT');expect((await req(a,'GET',url)).json().intensity).toBe(2);
 });
 it('does not allow unversioned writes to legacy resources',async()=>{
  const a=await user(),first=await req(a,'POST','/api/v1/session-items',{content:'legacy'}),url='/api/v1/session-items/'+first.json().id;
  expect((await req(a,'PATCH',url,{content:'overwrite'})).json().code).toBe('EXPECTED_VERSION_REQUIRED');expect((await req(a,'DELETE',url)).json().code).toBe('EXPECTED_VERSION_REQUIRED');
  expect((await req(a,'PATCH',url,{content:'explicit',expectedVersion:1})).json().version).toBe(2);
 });
 it('refuses rollback that would forget successful sync receipts',async()=>{
  // Remove only synthetic internal-plan assignments to pass independent commercial rollback guards.
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='TRIAL'),status='EXPIRED' WHERE plan_id IN (SELECT id FROM app.plans WHERE code IN ('GUEST','BETA'))");
  await migrate(db.migrator,migrationDirectory,'down'); // Invitation onboarding.
 await migrate(db.migrator,migrationDirectory,'down'); // Push devices.
 await migrate(db.migrator,migrationDirectory,'down'); // Canonical catalog.
 await migrate(db.migrator,migrationDirectory,'down'); // Beta/Trial alignment.
  await migrate(db.migrator,migrationDirectory,'down'); // Worker heartbeat.
  await migrate(db.migrator,migrationDirectory,'down'); // Queue overview.
  await migrate(db.migrator,migrationDirectory,'down'); // Storage cleanup.
  await migrate(db.migrator,migrationDirectory,'down'); // Care mail.
  await migrate(db.migrator,migrationDirectory,'down'); // Billing worker.
  await migrate(db.migrator,migrationDirectory,'down'); // Checkout recovery.
  await migrate(db.migrator,migrationDirectory,'down'); // Account/privacy, no fixtures in this suite.
  await migrate(db.migrator,migrationDirectory,'down');
  try{await expect(migrate(db.migrator,migrationDirectory,'down')).rejects.toThrow('Offline sync data exists');}finally{await migrate(db.migrator,migrationDirectory,'up');}
 });
});
