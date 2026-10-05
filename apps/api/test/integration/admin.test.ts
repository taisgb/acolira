import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect } from 'vitest';
import { createTestDatabase } from './helpers/database.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { totp } from '../../src/modules/admin/totp.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { TokenService } from '../../src/modules/auth/tokens.js';
import { assertDatabaseSecurity } from '../../src/infrastructure/database/security.js';
import { buildApp } from '../../src/app.js';
import type { Identity } from '../../src/security/authentication.js';
import {migrate} from '../../src/infrastructure/database/migrate.js';
import {migrationDirectory} from './helpers/database.js';
import {queueOverview,workerStatus} from '../../src/modules/admin/queue-contracts.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,app:Awaited<ReturnType<typeof buildApp>>;
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care:createCareServices(db.runtime,config,crypto,{send:async()=>{}}),sessionItems:new SessionItemService(db.runtime,crypto,null),checkDatabase:async()=>assertDatabaseSecurity(db.runtime)});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db?.close();});
async function administrator(){const email=`admin-${v7()}@example.com`;const result=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Operação'});return {...result,email,secret:new URL(result.otpauthUri).searchParams.get('secret')!};}
async function login(a:Awaited<ReturnType<typeof administrator>>,code=totp(a.secret,Math.floor(Date.now()/30000))){return app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email:a.email,password,code}});}
async function signedAdmin(){const a=await administrator(),r=await login(a);expect(r.statusCode,r.body).toBe(200);const pair=r.json();const verified=await auth.authenticate(`Bearer ${pair.accessToken}`);return {...a,pair,identity:verified.identity};}
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'){const email=`user-${v7()}@example.com`;await auth.register({email,password,role,displayName:'Conta de teste'});const pair=await auth.login(email,password);const u=await auth.authenticate(`Bearer ${pair.accessToken}`);return {id:u.identity.userId,identity:u.identity,pair,email};}
const bearer=(token:string)=>({authorization:`Bearer ${token}`});
describe.sequential('administration requires MFA and remains outside clinical data',()=>{
 it('provisions encrypted MFA and does not allow registration or password-only admin login',async()=>{
  const a=await administrator();const stored=(await db.admin.query('SELECT * FROM auth_private.admin_mfa WHERE user_id=$1',[a.userId])).rows[0];expect(JSON.stringify(stored)).not.toContain(a.secret);expect(stored.confirmed_at).toBeNull();
  expect((await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:a.email,password}})).statusCode).toBe(401);
  expect((await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email:a.email,password}})).statusCode).toBe(400);
  expect((await app.inject({method:'POST',url:'/api/v1/auth/register',payload:{email:a.email,password,role:'ADMIN',displayName:'Admin'}})).statusCode).toBe(400);
  await expect(provisionAdmin(db.runtime,crypto,{mode:'create',email:`denied-${v7()}@example.com`,password,displayName:'Admin'})).rejects.toThrow('Migration role required');
 });
 it('rejects wrong, expired, unknown-account and ordinary-user MFA credentials uniformly',async()=>{
  const a=await administrator(),u=await user();
  expect((await login(a,totp(a.secret,Math.floor(Date.now()/30000)-3))).statusCode).toBe(401);
  const codes=[];for(const email of [u.email,`${v7()}@example.com`,a.email]){const r=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email,password:'not-the-password',code:'000000'}});codes.push([r.statusCode,r.json().code]);}
  expect(codes).toEqual(Array(3).fill([401,'INVALID_CREDENTIALS']));
 });
 it('consumes a TOTP once under concurrent requests and creates only one session',async()=>{
  const a=await administrator(),code=totp(a.secret,Math.floor(Date.now()/30000));const responses=await Promise.all([login(a,code),login(a,code)]);expect(responses.map(r=>r.statusCode).sort()).toEqual([200,401]);
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.sessions WHERE user_id=$1',[a.userId])).rows[0].n).toBe(1);
  expect((await login(a,code)).statusCode).toBe(401);
 });
 it('locks repeated invalid MFA at the account level',async()=>{
  const a=await administrator();for(let i=0;i<5;i++)expect((await login(a,totp(a.secret,Math.floor(Date.now()/30000)-5))).statusCode).toBe(401);
  expect((await login(a)).statusCode).toBe(401);expect((await db.admin.query('SELECT locked_until>now() AS locked FROM auth_private.credentials WHERE user_id=$1',[a.userId])).rows[0].locked).toBe(true);
 });
 it('requires MFA-backed live sessions in API and SQL, never only the ADMIN role',async()=>{
  const a=await signedAdmin(),u=await user();
  expect((await app.inject({url:'/api/v1/admin/users'})).statusCode).toBe(401);
  expect((await app.inject({url:'/api/v1/admin/users',headers:bearer(u.pair.accessToken)})).statusCode).toBe(403);
  for(const actor of [{userId:a.userId,role:'ADMIN' as const},{...a.identity,sessionId:v7()}, {...u.identity,sessionId:a.identity.sessionId!}])await expect(withIdentity(db.runtime,actor,c=>c.query('SELECT admin_api.overview()'))).rejects.toMatchObject({code:'42501'});
  const forged=await new TokenService(authConfig).issue({userId:a.userId,role:'ADMIN'},v7());expect((await app.inject({url:'/api/v1/admin/users',headers:bearer(forged)})).statusCode).toBe(401);
  const noMfa=v7();await db.admin.query("INSERT INTO app.sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[noMfa,a.userId]);
  const token=await new TokenService(authConfig).issue({userId:a.userId,role:'ADMIN'},noMfa);expect((await app.inject({url:'/api/v1/admin/users',headers:bearer(token)})).statusCode).toBe(401);
  expect((await app.inject({url:'/api/v1/admin/users',headers:bearer(a.pair.accessToken)})).statusCode).toBe(200);
 });
 it('rotates admin refresh without extending the eight-hour absolute session',async()=>{
  const a=await signedAdmin();const refreshed=await auth.refresh(a.pair.refreshToken);expect(refreshed.refreshExpiresAt).toBe(a.pair.refreshExpiresAt);
  expect((await app.inject({url:'/api/v1/me',headers:bearer(refreshed.accessToken)})).statusCode).toBe(200);
  await expect(auth.refresh(a.pair.refreshToken)).rejects.toMatchObject({statusCode:401});
  expect((await app.inject({url:'/api/v1/admin/overview',headers:bearer(refreshed.accessToken)})).statusCode).toBe(401);
 });
 it('expires MFA sessions and revokes access after password/MFA reset or account blocking',async()=>{
  const a=await signedAdmin();await provisionAdmin(db.migrator,crypto,{mode:'reset-mfa',email:a.email,password,displayName:'Admin'});
  expect((await app.inject({url:'/api/v1/admin/overview',headers:bearer(a.pair.accessToken)})).statusCode).toBe(401);await expect(auth.refresh(a.pair.refreshToken)).rejects.toMatchObject({statusCode:401});
  const b=await signedAdmin();await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[b.userId]);expect((await app.inject({url:'/api/v1/admin/overview',headers:bearer(b.pair.accessToken)})).statusCode).toBe(401);
  const c=await signedAdmin();await db.admin.query("UPDATE app.sessions SET created_at=now()-interval '9 hours',mfa_verified_at=now()-interval '9 hours',expires_at=now()-interval '1 hour' WHERE user_id=$1",[c.userId]);expect((await app.inject({url:'/api/v1/admin/overview',headers:bearer(c.pair.accessToken)})).statusCode).toBe(401);await expect(auth.refresh(c.pair.refreshToken)).rejects.toMatchObject({statusCode:401});
 });
 it('lists only operational projections, audits reads, and denies clinical content even with valid MFA',async()=>{
  const a=await signedAdmin(),patient=await user();const text=`clinical-${v7()}`;
  const note=await app.inject({method:'POST',url:'/api/v1/session-items',headers:bearer(patient.pair.accessToken),payload:{content:text}});expect(note.statusCode,note.body).toBe(201);
  for(const resource of ['users','relationships','invitations','subscriptions','plans','audit','overview']){
   const r=await app.inject({url:`/api/v1/admin/${resource}`,headers:bearer(a.pair.accessToken)});expect(r.statusCode,r.body).toBe(200);expect(r.body).not.toContain(text);expect(r.body).not.toContain('token_hash');expect(r.body).not.toContain('secret_encrypted');
  }
  expect((await app.inject({url:`/api/v1/session-items/${note.json().id}`,headers:bearer(a.pair.accessToken)})).statusCode).toBe(403);
  expect((await app.inject({method:'POST',url:`/api/v1/session-items/${note.json().id}/audio-url`,headers:bearer(a.pair.accessToken)})).statusCode).toBe(403);
  for(const table of ['session_items','emotional_records'])expect((await withIdentity(db.runtime,a.identity,c=>c.query(`SELECT * FROM app.${table}`))).rowCount).toBe(0);
  await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT * FROM auth_private.admin_mfa'))).rejects.toMatchObject({code:'42501'});
  await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT * FROM app.audit_logs'))).rejects.toMatchObject({code:'42501'});
  expect((await db.admin.query("SELECT count(*)::int AS n FROM app.audit_logs WHERE actor_user_id=$1 AND action LIKE 'ADMIN_LIST_%'",[a.userId])).rows[0].n).toBe(6);
 });
 it('blocks/reactivates accounts without restoring revoked sessions and rejects role mass assignment',async()=>{
  const a=await signedAdmin(),patient=await user();const url=`/api/v1/admin/users/${patient.id}/status`;
  expect((await app.inject({method:'PATCH',url,headers:bearer(a.pair.accessToken),payload:{status:'BLOCKED',role:'ADMIN'}})).statusCode).toBe(400);
  expect((await app.inject({method:'PATCH',url,headers:bearer(a.pair.accessToken),payload:{status:'BLOCKED'}})).statusCode).toBe(204);
  expect((await app.inject({url:'/api/v1/me',headers:bearer(patient.pair.accessToken)})).statusCode).toBe(401);
  expect((await app.inject({method:'PATCH',url,headers:bearer(a.pair.accessToken),payload:{status:'ACTIVE'}})).statusCode).toBe(204);
  expect((await app.inject({url:'/api/v1/me',headers:bearer(patient.pair.accessToken)})).statusCode).toBe(401);
  expect((await app.inject({method:'PATCH',url:`/api/v1/admin/users/${a.userId}/status`,headers:bearer(a.pair.accessToken),payload:{status:'BLOCKED'}})).statusCode).toBe(404);
 });
 it('grants/revokes Guest and bounds trial extensions without financial authority bypass',async()=>{
  const a=await signedAdmin(),psych=await user('PSYCHOLOGIST'),patient=await user();const headers=bearer(a.pair.accessToken);
  const trialEnd=(await db.admin.query('SELECT trial_started_at FROM app.subscriptions WHERE id=$1',[psych.id])).rows[0].trial_started_at as Date;
  const endsAt=new Date(trialEnd.getTime()+40*86400000).toISOString();
  expect((await app.inject({method:'POST',url:`/api/v1/admin/subscriptions/${psych.id}/extend-trial`,headers,payload:{endsAt}})).statusCode).toBe(204);
  expect((await app.inject({method:'POST',url:`/api/v1/admin/subscriptions/${psych.id}/extend-trial`,headers,payload:{endsAt}})).statusCode).toBe(204);
  expect((await db.admin.query('SELECT trial_ends_at FROM app.subscriptions WHERE id=$1',[psych.id])).rows[0].trial_ends_at.toISOString()).toBe(endsAt);
  expect((await app.inject({method:'POST',url:`/api/v1/admin/subscriptions/${psych.id}/extend-trial`,headers,payload:{endsAt:"invalid"}})).statusCode).toBe(400);
  const url=`/api/v1/admin/subscriptions/${psych.id}/guest`;
  expect((await app.inject({method:'PUT',url,headers:bearer(patient.pair.accessToken),payload:{enabled:true}})).statusCode).toBe(403);
  expect((await app.inject({method:'PUT',url,headers,payload:{enabled:true}})).statusCode).toBe(204);
  expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE id=$1',[psych.id])).rows[0].status).toBe('GUEST');
  expect((await app.inject({method:'POST',url:`/api/v1/admin/subscriptions/${psych.id}/extend-trial`,headers,payload:{endsAt:new Date(Date.now()+45*86400000).toISOString()}})).statusCode).toBe(409);
  expect((await app.inject({method:'PUT',url,headers,payload:{enabled:false}})).statusCode).toBe(204);
  expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE id=$1',[psych.id])).rows[0].status).toBe('SUSPENDED');
 });
 it('assigns BETA, ends it individually and in bulk, migrates to a fresh Trial and never touches Guest',async()=>{
  const a=await signedAdmin(),beta=await user('PSYCHOLOGIST'),guest=await user('PSYCHOLOGIST'),patient=await user();const headers=bearer(a.pair.accessToken);const rel=v7();
  await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[rel,beta.id,patient.id]);
  expect((await app.inject({method:'PUT',url:`/api/v1/admin/subscriptions/${beta.id}/beta`,headers,payload:{enabled:true}})).statusCode).toBe(204);
  const assigned=(await db.admin.query("SELECT s.status,p.code AS code,p.patient_limit FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=$1",[beta.id])).rows[0];expect(assigned).toMatchObject({status:'BETA',code:'BETA',patient_limit:4});
  const mismatch=(await db.admin.query("SELECT b.feature FROM app.plan_features b JOIN app.plans bp ON bp.id=b.plan_id JOIN app.plan_features a ON a.feature=b.feature JOIN app.plans ap ON ap.id=a.plan_id WHERE bp.code='BETA' AND ap.code='ADVANCED' AND b.enabled<>a.enabled")).rowCount;expect(mismatch).toBe(0);
  expect((await db.admin.query('SELECT enabled FROM app.tool_beta_access WHERE psychologist_id=$1',[beta.id])).rows[0].enabled).toBe(true);
  expect((await app.inject({method:'PUT',url:`/api/v1/admin/subscriptions/${guest.id}/guest`,headers,payload:{enabled:true}})).statusCode).toBe(204);
  const bulk=await app.inject({method:'POST',url:'/api/v1/admin/beta/end',headers,payload:{}});expect(bulk.statusCode,bulk.body).toBe(200);expect(bulk.json().migrated).toBe(1);
  const migrated=(await db.admin.query('SELECT status,trial_started_at,trial_ends_at FROM app.subscriptions WHERE psychologist_id=$1',[beta.id])).rows[0];expect(migrated.status).toBe('TRIALING');expect(migrated.trial_ends_at-migrated.trial_started_at).toBe(30*86400000);
  expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE psychologist_id=$1',[guest.id])).rows[0].status).toBe('GUEST');expect((await db.admin.query('SELECT status FROM app.psychologist_patient_relationships WHERE id=$1',[rel])).rows[0].status).toBe('ACTIVE');
  expect((await app.inject({method:'POST',url:'/api/v1/admin/beta/end',headers,payload:{}})).json().migrated).toBe(0);
  expect((await app.inject({method:'PUT',url:`/api/v1/admin/subscriptions/${beta.id}/beta`,headers,payload:{enabled:true}})).statusCode).toBe(204);
  expect((await app.inject({method:'PUT',url:`/api/v1/admin/subscriptions/${beta.id}/beta`,headers,payload:{enabled:false}})).statusCode).toBe(204);
  expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE psychologist_id=$1',[beta.id])).rows[0].status).toBe('TRIALING');
 });
 it('ends links and cancels invitations without deleting patient data or exposing invite tokens',async()=>{
  const a=await signedAdmin(),psych=await user('PSYCHOLOGIST'),patient=await user();const rel=v7(),invite=v7();
  await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[rel,psych.id,patient.id]);
  await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[invite,psych.id,patient.email,randomBytes(32).toString('hex')]);
  expect((await app.inject({method:'POST',url:`/api/v1/admin/relationships/${rel}/end`,headers:bearer(a.pair.accessToken)})).statusCode).toBe(204);
  expect((await app.inject({method:'POST',url:`/api/v1/admin/invitations/${invite}/cancel`,headers:bearer(a.pair.accessToken)})).statusCode).toBe(204);
  expect((await app.inject({url:'/api/v1/me',headers:bearer(patient.pair.accessToken)})).statusCode).toBe(200);
  expect((await db.admin.query('SELECT status FROM app.invitations WHERE id=$1',[invite])).rows[0].status).toBe('CANCELED');
 });

 it('denies every operational mutation to ordinary users and SQL without an MFA session',async()=>{
  const a=await signedAdmin(),patient=await user(),id=v7();
  const actions=[
   {method:'PATCH' as const,url:'/users/'+id+'/status',payload:{status:'BLOCKED'}},
   {method:'PUT' as const,url:'/subscriptions/'+id+'/guest',payload:{enabled:true}},
   {method:'PUT' as const,url:'/subscriptions/'+id+'/beta',payload:{enabled:true}},
   {method:'POST' as const,url:'/beta/end',payload:{}},
   {method:'POST' as const,url:'/subscriptions/'+id+'/extend-trial',payload:{endsAt:new Date(Date.now()+86400000).toISOString()}},
   {method:'POST' as const,url:'/relationships/'+id+'/end'},
   {method:'POST' as const,url:'/invitations/'+id+'/cancel'},
  ];
  for(const action of actions)expect((await app.inject({...action,url:'/api/v1/admin'+action.url,headers:bearer(patient.pair.accessToken)})).statusCode).toBe(403);
  const actor:Identity={userId:a.userId,role:'ADMIN'};
  for(const [sql,args] of [
   ['SELECT admin_api.set_user_status($1,$2)',[patient.id,'BLOCKED']],
   ['SELECT admin_api.set_guest($1,$2)',[patient.id,true]],
   ['SELECT admin_api.set_beta($1,$2)',[patient.id,true]],
   ['SELECT admin_api.end_beta()',[]],
   ['SELECT admin_api.extend_trial($1,$2)',[patient.id,new Date().toISOString()]],
   ['SELECT admin_api.end_relationship($1)',[id]],
   ['SELECT admin_api.cancel_invitation($1)',[id]],
  ] as const)await expect(withIdentity(db.runtime,actor,c=>c.query(sql,[...args]))).rejects.toMatchObject({code:'42501'});
 });
 it('refuses Guest when a professional has an unresolved checkout',async()=>{
  const a=await signedAdmin(),psych=await user('PSYCHOLOGIST');await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[psych.id]);
  const price=(await db.admin.query("SELECT r.id FROM app.plan_prices r JOIN app.plans p ON p.id=r.plan_id WHERE p.code='ESSENTIAL' AND r.billing_cycle='MONTHLY'")).rows[0].id;
  const reservation=await withIdentity(db.runtime,psych.identity,c=>c.query('SELECT billing_api.reserve_checkout($1,$2,$3) AS result',[v7(),v7(),price]));expect(reservation.rows[0].result.status).toBe('CREATING');
  expect((await app.inject({method:'PUT',url:'/api/v1/admin/subscriptions/'+psych.id+'/guest',headers:bearer(a.pair.accessToken),payload:{enabled:true}})).statusCode).toBe(403);
  expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE id=$1',[psych.id])).rows[0].status).toBe('TRIALING');
 });
 it('keeps database security assertions and clears session context after pool reuse',async()=>{
  const a=await signedAdmin();await assertDatabaseSecurity(db.runtime);await withIdentity(db.runtime,a.identity,c=>c.query('SELECT admin_api.overview()'));
  const absent:Identity={userId:a.userId,role:'ADMIN'};expect((await withIdentity(db.runtime,absent,c=>c.query('SELECT app.admin_authorized() AS allowed'))).rows[0].allowed).toBe(false);
  await expect(withIdentity(db.runtime,a.identity,async c=>{await c.query('SELECT admin_api.overview()');throw new Error('rollback');})).rejects.toThrow('rollback');
  expect((await withIdentity(db.runtime,absent,c=>c.query('SELECT app.admin_authorized() AS allowed'))).rows[0].allowed).toBe(false);
 });
});

const queueUrl='/api/v1/admin/background-jobs/overview';
async function clearQueueFixtures(){for(const table of ['auth_private.recovery_outbox','auth_private.account_outbox','care_private.mail_outbox','billing_private.recovery_jobs','care_private.storage_cleanup'])await db.admin.query(`DELETE FROM ${table}`);}
it('returns all five empty operational queues with null dates and audits the read',async()=>{
 await clearQueueFixtures();const a=await signedAdmin();const r=await app.inject({url:queueUrl,headers:bearer(a.pair.accessToken)});
 expect(r.statusCode,r.body).toBe(200);expect(r.headers['cache-control']).toBe('no-store');const data=queueOverview.parse(r.json());expect(data.queues).toHaveLength(5);
 for(const q of data.queues){expect(q.total).toBe(0);expect(q.pending).toBe(0);expect(q.oldestPendingAt).toBeNull();expect(q.oldestReadyAt).toBeNull();}
 expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE action='ADMIN_QUEUE_OVERVIEW' AND actor_user_id=$1 AND resource_id IS NULL",[a.userId])).rowCount).toBe(1);
});
it('classifies persisted states without mutating queues or disclosing private metadata',async()=>{
 await clearQueueFixtures();const a=await signedAdmin(),u=await user(),psych=await user('PSYCHOLOGIST');
 const secret='NEVER-RETURN-email-token-storage-ciphertext';
 await db.admin.query("INSERT INTO care_private.mail_outbox(id,user_id,kind,token_hash,payload_encrypted,expires_at,created_at) VALUES($1,$2,'verify-email',repeat('a',64),$3,now()-interval '1 hour',now()-interval '2 hours')",[v7(),u.id,{secret}]);
 await db.admin.query("INSERT INTO care_private.mail_outbox(id,user_id,kind,token_hash,payload_encrypted,expires_at,status) VALUES($1,$2,'verify-email',repeat('b',64),NULL,now()+interval '1 hour','FAILED')",[v7(),u.id]);
 await db.admin.query("INSERT INTO auth_private.account_outbox(id,user_id,kind,status,payload_encrypted,expires_at) VALUES($1,$2,'email-changed','DELIVERED',NULL,now()+interval '1 hour')",[v7(),u.id]);
 await db.admin.query("INSERT INTO auth_private.recovery_outbox(id,user_id,kind,status,payload_encrypted,expires_at) VALUES($1,$2,'password-changed','CANCELED',NULL,now()+interval '1 hour')",[v7(),u.id]);
 for(const [status,attempts,available,lease] of [['PENDING',0,'-1 hour',null],['PENDING',1,'-30 minutes','-1 minute'],['PENDING',0,'1 hour',null],['PENDING',1,'-1 hour','1 minute'],['PENDING',5,'-1 hour',null],['DELETED',1,'-1 hour',null],['REVIEW',5,'-1 hour',null]] as const){
  await db.admin.query("INSERT INTO care_private.storage_cleanup(id,storage_key,status,attempts,available_at,claim_id,lease_until) VALUES($1,$2,$3,$4,now()+$5::interval,$6,CASE WHEN $7::text IS NULL THEN NULL ELSE now()+$7::interval END)",[v7(),`session-audio/${v7()}.wav`,status,attempts,available,lease?v7():null,lease]);
 }
 await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[psych.id]);
 const price=(await db.admin.query("SELECT r.id FROM app.plan_prices r JOIN app.plans p ON p.id=r.plan_id WHERE p.code='ESSENTIAL' AND r.billing_cycle='MONTHLY'")).rows[0].id;
 await withIdentity(db.runtime,psych.identity,c=>c.query('SELECT billing_api.reserve_checkout($1,$2,$3)',[v7(),v7(),price]));
 const before=(await db.admin.query('SELECT * FROM care_private.storage_cleanup ORDER BY id')).rows;
 const r=await app.inject({url:queueUrl,headers:bearer(a.pair.accessToken)});expect(r.statusCode,r.body).toBe(200);const data=queueOverview.parse(r.json());
 const queues=Object.fromEntries(data.queues.map(q=>[q.queue,q]));
 expect(queues.STORAGE_CLEANUP).toMatchObject({total:7,pending:5,succeeded:1,review:1,inFlight:1,ready:2,scheduled:1,awaitingFinalization:1,expiredLeases:1,retrying:3});
 expect(queues.CARE_MAIL).toMatchObject({total:2,pending:1,failed:1,awaitingFinalization:1,ready:0});
 expect(queues.ACCOUNT_MAIL).toMatchObject({total:1,succeeded:1});expect(queues.PASSWORD_MAIL).toMatchObject({total:1,canceled:1});expect(queues.BILLING_RECOVERY).toMatchObject({total:1,pending:1,scheduled:1});
 for(const q of data.queues){expect(q.pending).toBe(q.ready+q.scheduled+q.inFlight+q.awaitingFinalization);expect(q.total).toBe(q.pending+q.succeeded+q.canceled+q.expired+q.failed+q.review);}
 for(const value of [secret,u.id,u.email,psych.id,'session-audio/','payload_encrypted','token_hash','claim_id'])expect(r.body).not.toContain(value);
 expect((await db.admin.query('SELECT * FROM care_private.storage_cleanup ORDER BY id')).rows).toEqual(before);
 expect((await db.admin.query("SELECT status FROM care_private.mail_outbox WHERE status='PENDING'")).rowCount).toBe(1);
});
it('denies unauthenticated users, patients, psychologists and ADMIN without live MFA in HTTP and SQL',async()=>{
 const a=await signedAdmin();expect((await app.inject({url:queueUrl})).statusCode).toBe(401);
 for(const role of ['PATIENT','PSYCHOLOGIST'] as const){const u=await user(role);expect((await app.inject({url:queueUrl,headers:bearer(u.pair.accessToken)})).statusCode).toBe(403);await expect(withIdentity(db.runtime,u.identity,c=>c.query('SELECT admin_api.queue_overview()'))).rejects.toMatchObject({code:'42501'});}
 await expect(withIdentity(db.runtime,{userId:a.userId,role:'ADMIN'},c=>c.query('SELECT admin_api.queue_overview()'))).rejects.toMatchObject({code:'42501'});
 await db.admin.query("UPDATE app.sessions SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 second' WHERE id=$1",[a.identity.sessionId]);
 expect((await app.inject({url:queueUrl,headers:bearer(a.pair.accessToken)})).statusCode).toBe(401);
 await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT admin_api.queue_overview()'))).rejects.toMatchObject({code:'42501'});
});
it('refuses patient filters, audits no failed read and rate limits overview calls',async()=>{
 const a=await signedAdmin();expect((await app.inject({url:queueUrl+'?patientId='+v7(),headers:bearer(a.pair.accessToken)})).statusCode).toBe(400);
 expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE action='ADMIN_QUEUE_OVERVIEW' AND actor_user_id=$1",[a.userId])).rowCount).toBe(0);
 let limited=false;for(let i=0;i<11;i++){const r=await app.inject({url:queueUrl,headers:bearer(a.pair.accessToken)});if(r.statusCode===429)limited=true;else expect(r.statusCode,r.body).toBe(200);}expect(limited).toBe(true);
});
it('fails readiness when the overview function is missing and preserves queue data on rollback',async()=>{
 await migrate(db.migrator,migrationDirectory,'down'); // Invitation onboarding.
 await migrate(db.migrator,migrationDirectory,'down'); // Push devices.
 await migrate(db.migrator,migrationDirectory,'down'); // Canonical catalog.
 await migrate(db.migrator,migrationDirectory,'down'); // Beta/Trial alignment.
 await migrate(db.migrator,migrationDirectory,'down'); // Worker heartbeat.
 const before=(await db.admin.query('SELECT count(*) FROM care_private.storage_cleanup')).rows[0].count;
 await migrate(db.migrator,migrationDirectory,'down');
 try {await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow();expect((await db.admin.query('SELECT count(*) FROM care_private.storage_cleanup')).rows[0].count).toBe(before);}
 finally {await migrate(db.migrator,migrationDirectory,'up');}
 await assertDatabaseSecurity(db.runtime);
});

const workersUrl='/api/v1/admin/background-jobs/workers';
const registerWorker=async(instance=v7(),enabled=true,poll=5000)=>{await db.runtime.query("SELECT care_api.register_worker($1,'CARE_MAIL',$2,$3)",[instance,enabled,poll]);return instance;};
const startCycle=async(instance:string,cycle=v7())=>{await db.runtime.query("SELECT care_api.start_worker_cycle($1,'CARE_MAIL',$2)",[instance,cycle]);return cycle;};
const finishCycle=async(instance:string,cycle:string,outcome='IDLE')=>(await db.runtime.query("SELECT care_api.finish_worker_cycle($1,'CARE_MAIL',$2,$3) AS done",[instance,cycle,outcome])).rows[0].done as boolean;
const workerView=async(a:Awaited<ReturnType<typeof signedAdmin>>)=>workerStatus.parse(await admin.workerStatus(a.identity,100,0));
it('reports distinct disabled, starting, running, idle and degraded worker states without private data',async()=>{
 await db.admin.query('TRUNCATE care_private.worker_heartbeats');const a=await signedAdmin(),instance=await registerWorker();
 const r=await app.inject({url:workersUrl,headers:bearer(a.pair.accessToken)});expect(r.statusCode,r.body).toBe(200);expect(r.headers['cache-control']).toBe('no-store');expect(workerStatus.parse(r.json()).items[0]).toMatchObject({state:'STARTING',lastOutcome:null,lastHealthyCycleAt:null});
 const cycle=await startCycle(instance);expect((await workerView(a)).items[0]!.state).toBe('RUNNING');expect(await finishCycle(instance,cycle)).toBe(true);
 const healthy=(await workerView(a)).items[0]!;expect(healthy.state).toBe('IDLE');expect(healthy.lastHealthyCycleAt).not.toBeNull();
 await finishCycle(instance,await startCycle(instance),'RETRY');const failed=await workerView(a);expect(failed.needsAttention).toBe(1);expect(failed.items[0]).toMatchObject({state:'DEGRADED',lastOutcome:'RETRY',lastHealthyCycleAt:healthy.lastHealthyCycleAt});
 const disabled=await registerWorker(v7(),false);expect((await db.runtime.query("SELECT care_api.start_worker_cycle($1,'CARE_MAIL',$2) AS done",[disabled,v7()])).rows[0].done).toBe(false);
 expect((await workerView(a)).items.find(w=>w.instanceId===disabled)!.state).toBe('DISABLED');
 for(const field of ['cycle_id','email','password','token','payload','storage_key','sessionId'])expect(r.body).not.toContain(field);
 expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE action='ADMIN_WORKER_STATUS' AND actor_user_id=$1",[a.userId])).rowCount).toBeGreaterThan(0);
});
it('detects an offline instance independently from a stalled worker and uses the configured polling bound',async()=>{
 await db.admin.query('TRUNCATE care_private.worker_heartbeats');const a=await signedAdmin(),offline=await registerWorker(),stalled=await registerWorker(),slow=await registerWorker(v7(),true,60000);
 for(const i of [stalled,slow])await startCycle(i);
 await db.admin.query("UPDATE care_private.worker_heartbeats SET observed_at=now()-interval '61 seconds' WHERE instance_id=$1",[offline]);
 await db.admin.query("UPDATE care_private.worker_heartbeats SET registered_at=now()-interval '5 minutes',started_at=now()-interval '121 seconds' WHERE instance_id IN ($1,$2)",[stalled,slow]);
 await db.runtime.query('SELECT care_api.pulse_workers($1)',[stalled]);const view=await workerView(a),states=Object.fromEntries(view.items.map(w=>[w.instanceId,w]));
 expect(states[offline]!.state).toBe('OFFLINE');expect(states[stalled]!.state).toBe('STALLED');expect(states[slow]).toMatchObject({state:'RUNNING',stallAfterMs:180000});expect(view.needsAttention).toBe(2);
 // A healthy instance pulse must never erase stalled execution timestamps.
 expect(states[stalled]!.lastFinishedAt).toBeNull();
});
it('isolates replicas, rejects stale completions and retains the old boot when a process restarts',async()=>{
 await db.admin.query('TRUNCATE care_private.worker_heartbeats');const a=await signedAdmin(),first=await registerWorker(),second=await registerWorker();
 const old=await startCycle(first),next=await startCycle(first),other=await startCycle(second);
 expect(await finishCycle(first,old,'OK')).toBe(false);expect(await finishCycle(second,next,'OK')).toBe(false);expect(await finishCycle(first,next,'OK')).toBe(true);expect(await finishCycle(first,next,'ERROR')).toBe(false);expect(await finishCycle(second,other,'ERROR')).toBe(true);
 await db.runtime.query('SELECT care_api.stop_workers($1)',[first]);const before=(await db.admin.query('SELECT observed_at FROM care_private.worker_heartbeats WHERE instance_id=$1',[first])).rows[0];
 await db.runtime.query('SELECT care_api.pulse_workers($1)',[first]);expect((await db.admin.query('SELECT observed_at FROM care_private.worker_heartbeats WHERE instance_id=$1',[first])).rows[0]).toEqual(before);
 expect(await finishCycle(first,next,'OK')).toBe(false);await expect(registerWorker(first)).rejects.toMatchObject({code:'23514'});
 const restarted=await registerWorker();const items=(await workerView(a)).items;expect(items).toHaveLength(3);expect(items.find(w=>w.instanceId===first)!.state).toBe('STOPPED');expect(items.find(w=>w.instanceId===restarted)!.state).toBe('STARTING');expect(items.find(w=>w.instanceId===second)!.state).toBe('DEGRADED');
});
it('denies unauthorized heartbeat reads and raw table access, validates pagination and outcome codes',async()=>{
 const a=await signedAdmin(),instance=await registerWorker(),cycle=await startCycle(instance);
 expect((await app.inject({url:workersUrl})).statusCode).toBe(401);
 for(const role of ['PATIENT','PSYCHOLOGIST'] as const){const u=await user(role);expect((await app.inject({url:workersUrl,headers:bearer(u.pair.accessToken)})).statusCode).toBe(403);await expect(withIdentity(db.runtime,u.identity,c=>c.query('SELECT admin_api.worker_status(25,0)'))).rejects.toMatchObject({code:'42501'});}
 await expect(withIdentity(db.runtime,{userId:a.userId,role:'ADMIN'},c=>c.query('SELECT admin_api.worker_status(25,0)'))).rejects.toMatchObject({code:'42501'});
 await expect(db.runtime.query('SELECT * FROM care_private.worker_heartbeats')).rejects.toMatchObject({code:'42501'});
 await expect(finishCycle(instance,cycle,'secret provider URL')).rejects.toMatchObject({code:'23514'});await expect(registerWorker(v7(),true,0)).rejects.toMatchObject({code:'23514'});
 expect((await app.inject({url:workersUrl+'?limit=101',headers:bearer(a.pair.accessToken)})).statusCode).toBe(400);
 const page=await app.inject({url:workersUrl+'?limit=1&offset=0',headers:bearer(a.pair.accessToken)});expect(workerStatus.parse(page.json()).items).toHaveLength(1);
 await db.admin.query('UPDATE app.sessions SET revoked_at=now() WHERE id=$1',[a.identity.sessionId]);expect((await app.inject({url:workersUrl,headers:bearer(a.pair.accessToken)})).statusCode).toBe(401);
});
it('guards heartbeat history on rollback and detects loss of the registration grant',async()=>{
 await registerWorker();await migrate(db.migrator,migrationDirectory,'down'); // Invitation onboarding.
 await migrate(db.migrator,migrationDirectory,'down'); // Push devices.
 await migrate(db.migrator,migrationDirectory,'down'); // Canonical catalog.
 await migrate(db.migrator,migrationDirectory,'down'); // Beta/Trial alignment.
 try {await expect(migrate(db.migrator,migrationDirectory,'down')).rejects.toThrow('Worker heartbeat history exists');}
 finally {await migrate(db.migrator,migrationDirectory,'up');}
 await db.admin.query('REVOKE EXECUTE ON FUNCTION care_api.register_worker(uuid,text,boolean,integer) FROM acolira_app');
 try{await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow();}finally{await db.admin.query('GRANT EXECUTE ON FUNCTION care_api.register_worker(uuid,text,boolean,integer) TO acolira_app');}
 await assertDatabaseSecurity(db.runtime);
});


