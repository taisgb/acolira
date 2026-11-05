import {spawnSync} from 'node:child_process';
import {hasM4aSignature} from '../../src/infrastructure/storage/transcode.js';
import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import { probeBlockedRollback } from './helpers/rollback.js';
import {StorageCleanupWorker} from '../../src/infrastructure/storage/cleanup.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {loadConfig} from '../../src/config/env.js';
import {buildApp} from '../../src/app.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {assertDatabaseSecurity} from '../../src/infrastructure/database/security.js';
import {wav} from '../helpers/audio.js';
const old=()=>new Date(Date.now()-25*3600000),key=()=>`session-audio/${v7()}.wav`;
class Storage {
 objects=new Map<string,{bytes:Buffer;modified:Date}>();failPut=false;failDelete=false;removed:string[]=[];
 async put(k:string,b:Buffer){this.objects.set(k,{bytes:b,modified:new Date()});if(this.failPut)throw Error('lost PUT response');}
 async remove(k:string){if(this.failDelete)throw Error('SECRET storage error');this.objects.delete(k);this.removed.push(k);}
 async download(){return 'https://private.example/temporary';}
 async openAudio(k:string){const item=this.objects.get(k);if(!item)throw Error('MISSING');return {body:Readable.from([item.bytes]),size:item.bytes.length};}
 async listAudio(){return {objects:[...this.objects].map(([k,o])=>({key:k,modified:o.modified}))};}
}
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,storage:Storage,worker:StorageCleanupWorker,items:SessionItemService,app:Awaited<ReturnType<typeof buildApp>>;
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));});
beforeEach(async()=>{await db.admin.query('TRUNCATE care_private.storage_cleanup');storage=new Storage();worker=new StorageCleanupWorker(db.runtime,storage);items=new SessionItemService(db.runtime,crypto,storage);app=await buildApp(config,{auth,sessionItems:items,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
const stage=async(k:string,date=old())=>(await db.runtime.query('SELECT care_api.stage_storage_orphan($1,$2,$3) AS value',[v7(),k,date])).rows[0].value as boolean;
const claim=async(nonce=v7())=>({nonce,job:(await db.runtime.query('SELECT * FROM care_api.claim_storage_cleanup($1)',[nonce])).rows[0] as {id:string;storage_key:string}|undefined});
const finish=async(id:string,nonce:string|null,success:boolean)=>(await db.runtime.query('SELECT care_api.finish_storage_cleanup($1,$2,$3) AS value',[id,nonce,success])).rows[0].value as string;
async function fixture(){
 const ids:string[]=[];let token='',psychToken='';
 for(const role of ['PSYCHOLOGIST','PATIENT'] as const){const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Cleanup fixture'});ids.push((await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1 RETURNING id',[email])).rows[0].id);if(role==='PATIENT')token=(await auth.login(email,password)).accessToken;else psychToken=(await auth.login(email,password)).accessToken;}
 const psych=ids[0]!,patient=ids[1]!;
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '1 month' WHERE psychologist_id=$1",[psych]);
 await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[v7(),psych,patient]);
 return {psych,patient,token,psychToken,identity:{userId:patient,role:'PATIENT' as const}};
}
it('preserves fresh or unknown objects and deletes only old unreferenced audio with durable audit',async()=>{
 const stale=key(),fresh=key(),unrelated='exports/old.wav';for(const k of [stale,fresh,unrelated])storage.objects.set(k,{bytes:wav(1),modified:k===fresh?new Date():old()});
 expect(await worker.scanPage()).toBe(1);expect(await worker.deleteOne()).toBe('DELETED');expect(storage.removed).toEqual([stale]);expect(await worker.deleteOne()).toBe('EMPTY');
 const row=(await db.admin.query('SELECT * FROM care_private.storage_cleanup')).rows[0];expect(row.status).toBe('DELETED');expect(row.attempts).toBe(1);
 expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE action='STORAGE_CLEANUP_DELETED' AND resource_id=$1",[row.id])).rowCount).toBe(1);
});
it('preserves references hidden by RLS, ended relationships, soft deletion and account deactivation',async()=>{
 const f=await fixture();const response=await app.inject({method:'POST',url:'/api/v1/session-items/audio',headers:{authorization:`Bearer ${f.token}`,'content-type':'audio/wav'},payload:wav(1)});expect(response.statusCode,response.body).toBe(201);
 const id=response.json().id as string,k=[...storage.objects.keys()][0]!;storage.objects.get(k)!.modified=old();
 expect((await db.runtime.query('SELECT id FROM app.session_items WHERE id=$1',[id])).rowCount).toBe(0);expect(await worker.scanPage()).toBe(0);
 await items.remove(f.identity,id,{expectedVersion:1});await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE patient_id=$1",[f.patient]);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[f.patient]);
 expect(await worker.scanPage()).toBe(0);expect(await worker.deleteOne()).toBe('EMPTY');expect(storage.objects.has(k)).toBe(true);
});
it('recovers PUT success with lost response after grace without immediate deletion',async()=>{
 const f=await fixture();storage.failPut=true;await expect(items.audio(f.identity,wav(1))).rejects.toThrow('lost PUT response');
 expect(storage.objects.size).toBe(1);expect(await worker.scanPage()).toBe(0);for(const o of storage.objects.values())o.modified=old();
 expect(await worker.scanPage()).toBe(1);expect(await worker.deleteOne()).toBe('DELETED');expect(storage.objects.size).toBe(0);
});
it('never stages an upload while its transaction is in progress, then preserves committed content',async()=>{
 const f=await fixture();let called=false;
 storage.put=async(k,b)=>{called=true;storage.objects.set(k,{bytes:b,modified:old()});expect(await stage(k)).toBe(false);expect(await worker.deleteOne()).toBe('EMPTY');};
 await items.audio(f.identity,wav(1));expect(called).toBe(true);expect(await worker.scanPage()).toBe(0);expect(storage.objects.size).toBe(1);
});
it('never allows a retired key to be attached by a later patient write',async()=>{
 const f=await fixture(),k=key();expect(await stage(k)).toBe(true);
 expect((await db.runtime.query('SELECT care_api.lock_storage_upload($1) AS allowed',[k])).rows[0].allowed).toBe(false);
 await expect(withIdentity(db.runtime,f.identity,c=>c.query("INSERT INTO app.session_items(id,patient_id,type,audio_storage_key,audio_duration_seconds,audio_size_bytes) VALUES($1,$2,'AUDIO',$3,1,32044)",[v7(),f.patient,k]))).rejects.toMatchObject({code:'23514'});
 expect(await worker.deleteOne()).toBe('DELETED');expect(await stage(k)).toBe(false);
});
it('retries transient deletion failures and fences stale or null completions',async()=>{
 const k=key();await stage(k);storage.failDelete=true;expect(await worker.deleteOne()).toBe('PENDING');
 expect(await worker.deleteOne()).toBe('EMPTY');await db.admin.query("UPDATE care_private.storage_cleanup SET available_at=now()-interval '1 second'");
 const first=await claim();expect(first.job).toBeDefined();expect((await claim()).job).toBeUndefined();
 await db.admin.query("UPDATE care_private.storage_cleanup SET lease_until=now()-interval '1 second'");const second=await claim();
 expect(await finish(first.job!.id,first.nonce,true)).toBe('SKIPPED');expect(await finish(first.job!.id,null,true)).toBe('SKIPPED');expect(await finish(second.job!.id,second.nonce,true)).toBe('DELETED');
});
it('caps failures at five attempts and leaves a review record without provider secrets',async()=>{
 await stage(key());storage.failDelete=true;
 for(let n=1;n<=5;n++){await db.admin.query("UPDATE care_private.storage_cleanup SET available_at=now()-interval '1 second'");expect(await worker.deleteOne()).toBe(n===5?'REVIEW':'PENDING');}
 expect(await worker.deleteOne()).toBe('EMPTY');const row=(await db.admin.query('SELECT * FROM care_private.storage_cleanup')).rows[0];expect(row.attempts).toBe(5);expect(JSON.stringify(row)).not.toContain('SECRET');
});
it('claims jobs exclusively across workers and recovers a crashed last lease into review',async()=>{
 await stage(key());const jobs=await Promise.all([claim(),claim()]);expect(jobs.filter(j=>j.job)).toHaveLength(1);
 await db.admin.query("UPDATE care_private.storage_cleanup SET attempts=5,lease_until=now()-interval '1 second'");expect((await claim()).job).toBeUndefined();expect((await db.admin.query('SELECT status FROM care_private.storage_cleanup')).rows[0].status).toBe('REVIEW');
});
it('keeps pagination on a failing page and cycles to the first page at the end',async()=>{
 const cursors:(string|undefined)[]=[],a=key(),b=key();let fail=true;
 const paged=new StorageCleanupWorker(db.runtime,{...storage,put:storage.put.bind(storage),remove:storage.remove.bind(storage),download:storage.download.bind(storage),listAudio:async cursor=>{cursors.push(cursor);if(cursor==='next'&&fail){fail=false;throw Error('listing failed');}return {objects:[{key:cursor?b:a,modified:old()}],...(cursor?{}:{cursor:'next'})};}});
 expect(await paged.scanPage()).toBe(1);await expect(paged.scanPage()).rejects.toThrow();expect(await paged.scanPage()).toBe(1);expect(await paged.scanPage()).toBe(0);expect(cursors).toEqual([undefined,'next','next',undefined]);
});
it('resurveys a late object after completed deletion without ever removing its key fence',async()=>{
 const k=key();await stage(k);expect(await worker.deleteOne()).toBe('DELETED');await db.admin.query("UPDATE care_private.storage_cleanup SET updated_at=now()-interval '25 hours'");expect(await stage(k)).toBe(true);expect(await worker.deleteOne()).toBe('DELETED');expect((await db.admin.query('SELECT count(*) FROM care_private.storage_cleanup')).rows[0].count).toBe('1');
});
it('denies direct runtime ledger access and refuses rollback that discards deletion fences',async()=>{
 await stage(key());await expect(db.runtime.query('SELECT * FROM care_private.storage_cleanup')).rejects.toMatchObject({code:'42501'});
 await expect(db.runtime.query('DELETE FROM care_private.storage_cleanup')).rejects.toMatchObject({code:'42501'});
 await expect(probeBlockedRollback(db.migrator,'0023_storage_cleanup'))
   .rejects.toThrow('Storage cleanup history exists');
});

it('fails readiness if the key protection trigger is disabled',async()=>{
 await assertDatabaseSecurity(db.runtime);await db.admin.query('ALTER TABLE app.session_items DISABLE TRIGGER storage_reference_guard');
 try {await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow('Unsafe database security configuration');}
 finally {await db.admin.query('ALTER TABLE app.session_items ENABLE TRIGGER storage_reference_guard');}
 await assertDatabaseSecurity(db.runtime);
});
it('rejects invalid scope and boundary dates and treats repeated scans as idempotent',async()=>{
 for(const k of ['../secret','other/file.wav','session-audio/not-a-uuid.wav',key().replace('.wav','.mp3')])expect(await stage(k)).toBe(false);
 expect(await stage(key(),new Date(Date.now()+3600000))).toBe(false);expect(await stage(key(),new Date(Date.now()-23*3600000))).toBe(false);
 const k=key();const staged=await Promise.all([stage(k),stage(k)]);expect(staged.filter(Boolean)).toHaveLength(1);
 expect(await stage(k)).toBe(false);expect((await db.admin.query('SELECT count(*) FROM care_private.storage_cleanup')).rows[0].count).toBe('1');
});

// New authenticated audio endpoint exercises the existing RLS boundary, not a signed URL.
it('streams own and linked audio only after authenticated authorization',async()=>{
 const f=await fixture();
 const upload=await app.inject({method:'POST',url:'/api/v1/session-items/audio',headers:{authorization:`Bearer ${f.token}`,'content-type':'audio/wav'},payload:wav(1)});
 expect(upload.statusCode,upload.body).toBe(201);
 const id=upload.json().id as string;
 const own=await app.inject({method:'GET',url:`/api/v1/session-items/${id}/audio`,headers:{authorization:`Bearer ${f.token}`}});
 expect(own.statusCode).toBe(200);expect(own.headers['content-type']).toContain('audio/wav');expect(own.headers['cache-control']).toContain('no-store');expect(own.rawPayload.subarray(0,4).toString()).toBe('RIFF');
 const shared=await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${id}/audio`,headers:{authorization:`Bearer ${f.psychToken}`}});
 expect(shared.statusCode).toBe(200);expect(shared.rawPayload.subarray(0,4).toString()).toBe('RIFF');
 expect((await app.inject({method:'GET',url:`/api/v1/session-items/${id}/audio`})).statusCode).toBe(401);
 expect((await app.inject({method:'GET',url:`/api/v1/session-items/${id}/audio`,headers:{authorization:`Bearer ${f.psychToken}`}})).statusCode).toBe(403);
 expect((await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${id}/audio`,headers:{authorization:`Bearer ${f.token}`}})).statusCode).toBe(403);
 // Different professional with no relationship cannot read linked audio.
 const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');
 await auth.register({email,password,role:'PSYCHOLOGIST',displayName:'Unrelated'});
 await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1',[email]);
 const otherToken=(await auth.login(email,password)).accessToken;
 const denied=await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${id}/audio`,headers:{authorization:`Bearer ${otherToken}`}});
 expect([403,404]).toContain(denied.statusCode);
 // A second patient must never read the original patient's audio, even with the ID.
 const otherEmail=`${v7()}@example.com`,otherPassword=randomBytes(24).toString('hex');
 await auth.register({email:otherEmail,password:otherPassword,role:'PATIENT',displayName:'Other patient'});
 await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1',[otherEmail]);
 const otherPatientToken=(await auth.login(otherEmail,otherPassword)).accessToken;
 const crossPatient=await app.inject({method:'GET',url:`/api/v1/session-items/${id}/audio`,headers:{authorization:`Bearer ${otherPatientToken}`}});
 expect(crossPatient.statusCode).toBe(404);
 await expect(items.sharedAudioStream({userId:f.patient,role:'ADMIN'},f.patient,id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
 await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE patient_id=$1",[f.patient]);
 const revoked=await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${id}/audio`,headers:{authorization:`Bearer ${f.psychToken}`}});
 expect([403,404]).toContain(revoked.statusCode);
});

// Requires migration 0047: lock/retirement fences accept AAC while preserving WAV records.
it('accepts AAC/M4A storage keys under the same orphan and reuse fences',async()=>{
 const m4a=`session-audio/${v7()}.m4a`;
 expect((await db.runtime.query('SELECT care_api.lock_storage_upload($1) AS allowed',[m4a])).rows[0].allowed).toBe(true);
 expect(await stage(m4a)).toBe(true);
 expect((await db.runtime.query('SELECT care_api.lock_storage_upload($1) AS allowed',[m4a])).rows[0].allowed).toBe(false);
 expect(await worker.deleteOne()).toBe('DELETED');
 expect((await db.admin.query('SELECT status FROM care_private.storage_cleanup WHERE storage_key=$1',[m4a])).rows[0].status).toBe('DELETED');
});

it('serves new AAC objects as audio/mp4 while continuing to serve legacy WAV',async()=>{
 const f=await fixture();const m4aKey=`session-audio/${v7()}.m4a`;
 const encoded=Buffer.alloc(128);encoded.writeUInt32BE(24,0);encoded.write('ftyp',4,'ascii');encoded.write('M4A ',8,'ascii');
 const result=await withIdentity(db.runtime,f.identity,async c=>{
  const lock=await c.query<{allowed:boolean}>('SELECT care_api.lock_storage_upload($1) AS allowed',[m4aKey]);
  expect(lock.rows[0]?.allowed).toBe(true);
  const row=await c.query<{id:string}>(`INSERT INTO app.session_items(id,patient_id,type,audio_storage_key,audio_duration_seconds,audio_size_bytes) VALUES($1,$2,'AUDIO',$3,1,$4) RETURNING id`,[v7(),f.patient,m4aKey,encoded.length]);
  return row.rows[0]!.id;
 });
 storage.objects.set(m4aKey,{bytes:encoded,modified:new Date()});
 const own=await app.inject({method:'GET',url:`/api/v1/session-items/${result}/audio`,headers:{authorization:`Bearer ${f.token}`}});
 expect(own.statusCode).toBe(200);expect(own.headers['content-type']).toContain('audio/mp4');
 const shared=await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${result}/audio`,headers:{authorization:`Bearer ${f.psychToken}`}});
 expect(shared.statusCode).toBe(200);expect(shared.headers['content-type']).toContain('audio/mp4');
 const stranger=await app.inject({method:'GET',url:`/api/v1/session-items/${result}/audio`});expect(stranger.statusCode).toBe(401);
 await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE patient_id=$1",[f.patient]);
 const revoked=await app.inject({method:'GET',url:`/api/v1/psychologist/patients/${f.patient}/session-items/${result}/audio`,headers:{authorization:`Bearer ${f.psychToken}`}});
 expect([403,404]).toContain(revoked.statusCode);
});

const hasAacEncoder=spawnSync('ffmpeg',['-hide_banner','-version'],{stdio:'ignore',timeout:5000}).status===0;
it.skipIf(!hasAacEncoder)('creates AAC/M4A records end-to-end without exposing plaintext WAV in R2',async()=>{
 const f=await fixture();
 const encoderItems=new SessionItemService(db.runtime,crypto,storage,{outputFormat:'m4a',ffmpegPath:'ffmpeg'});
 const result=await encoderItems.audio(f.identity,wav(3));
 const row=(await db.admin.query<{audio_storage_key:string;audio_size_bytes:number}>('SELECT audio_storage_key,audio_size_bytes FROM app.session_items WHERE id=$1',[result.id])).rows[0]!;
 expect(row.audio_storage_key).toMatch(/^session-audio\/[a-f0-9-]+\.m4a$/);
 const object=storage.objects.get(row.audio_storage_key);
 expect(object).toBeDefined();expect(hasM4aSignature(object!.bytes)).toBe(true);
 expect(object!.bytes.length).toBe(row.audio_size_bytes);
 expect(object!.bytes.length).toBeLessThan(wav(3).length/3);
});
