import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {AdminService} from '../../src/modules/admin/service.js';
import {provisionAdmin} from '../../src/modules/admin/provision.js';
import {totp} from '../../src/modules/admin/totp.js';
import {FeedbackService} from '../../src/modules/feedback/service.js';
import {AccountService} from '../../src/modules/account/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {ToolService} from '../../src/modules/tools/service.js';
import {ToolRepository} from '../../src/modules/tools/repository.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import type {EmailDelivery,EmailMessage} from '../../src/infrastructure/email/service.js';
import type {Identity} from '../../src/security/authentication.js';
import {hashRefreshToken} from '../../src/modules/auth/tokens.js';
import {wav} from '../helpers/audio.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Mail implements EmailDelivery {messages:EmailMessage[]=[];fail=false;async send(m:EmailMessage){if(this.fail)throw Error('delivery failure');this.messages.push(m);}}
const mail=new Mail();let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,account:AccountService,items:SessionItemService,tools:ToolService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;password:string;token:string;refreshToken:string;identity:Identity};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);account=new AccountService(db.runtime,auth,crypto,mail);care=createCareServices(db.runtime,config,crypto,mail);items=new SessionItemService(db.runtime,crypto,{put:async()=>{},remove:async()=>{},download:async()=> 'https://private.example/temporary'});tools=new ToolService(new ToolRepository(db.runtime),crypto,care.entitlements);});
beforeEach(async()=>{mail.messages=[];mail.fail=false;await db.admin.query('TRUNCATE auth_private.account_outbox');app=await buildApp(config,{auth,admin,account,care,tools,sessionItems:items,checkDatabase:async()=>{}});});afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<User>{const email=v7()+'@example.com',password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Privacy fixture'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);return {id:verified.identity.userId,email,password,token:pair.accessToken,refreshToken:pair.refreshToken,identity:{...verified.identity,sessionId:verified.sessionId}};}
const req=(u:User,route:string,payload:object)=>app.inject({method:'POST',url:'/api/v1/me/'+route,headers:{authorization:'Bearer '+u.token},payload});
async function drain(){for(let n=0;n<20;n++){const outcome=await account.deliverOne();if(outcome==='EMPTY')return;if(outcome==='RETRY')throw Error('Unexpected retry');}throw Error('Unbounded outbox');}
async function requestEmail(u:User,email=v7()+'@example.com'){const r=await req(u,'email-change/request',{currentPassword:u.password,newEmail:email});expect(r.statusCode,r.body).toBe(202);await drain();return {email,token:mail.messages.findLast(m=>m.kind==='confirm-email-change'&&m.to===email)!.token};}
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-01','2020-01-01')",[id,psych.id,patient.id]);return id;}
const close=(u:User)=>req(u,'close-account',{currentPassword:u.password,confirmDeactivation:true,acknowledgeDataRetention:true});
const record=(u:User,context='PATIENT PRIVATE CONTEXT')=>care.records.create(u.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,occurredAt:new Date().toISOString(),context});
describe.sequential('account privacy and lifecycle',()=>{
 it.each(['PATIENT','PSYCHOLOGIST'] as const)('changes %s email after mailbox proof and invalidates every previous session',async role=>{
  const u=await user(role),second=await auth.login(u.email,u.password),change=await requestEmail(u);
  expect(mail.messages.some(m=>m.kind==='email-change-requested'&&m.to===u.email)).toBe(true);
  const stored=(await db.admin.query('SELECT * FROM auth_private.email_changes WHERE user_id=$1',[u.id])).rows[0];expect(stored.token_hash).toBe(hashRefreshToken(change.token));expect(JSON.stringify(stored)).not.toContain(change.token);
  const confirmation=await req(u,'email-change/confirm',{token:change.token});expect(confirmation.statusCode,confirmation.body).toBe(204);await drain();
  expect(mail.messages.some(m=>m.kind==='email-changed'&&m.to===u.email)).toBe(true);await expect(auth.login(u.email,u.password)).rejects.toMatchObject({statusCode:401});expect((await auth.login(change.email,u.password)).accessToken).toBeTruthy();
  await expect(auth.authenticate('Bearer '+u.token)).rejects.toMatchObject({statusCode:401});await expect(auth.authenticate('Bearer '+second.accessToken)).rejects.toMatchObject({statusCode:401});await expect(auth.refresh(u.refreshToken)).rejects.toMatchObject({statusCode:401});
  const after=await db.admin.query('SELECT role,email_verified_at FROM app.users WHERE id=$1',[u.id]);expect(after.rows[0].role).toBe(role);expect(after.rows[0].email_verified_at).toBeInstanceOf(Date);
 });
 it('does not reveal whether the requested address already belongs to another account',async()=>{
  const a=await user(),b=await user();const r=await req(a,'email-change/request',{currentPassword:a.password,newEmail:b.email});expect(r.statusCode).toBe(202);expect(r.json()).toEqual({status:'accepted'});await drain();expect(mail.messages).toEqual([]);expect((await db.admin.query('SELECT email FROM app.users WHERE id=$1',[a.id])).rows[0].email).toBe(a.email);
 });
 it('invalidates an earlier change even when the latest requested address is unavailable',async()=>{
  const a=await user(),b=await user(),first=await requestEmail(a);expect((await req(a,'email-change/request',{currentPassword:a.password,newEmail:b.email})).statusCode).toBe(202);expect((await req(a,'email-change/confirm',{token:first.token})).statusCode).toBe(400);
 });
 it('rejects wrong password and mass assignment before creating a challenge',async()=>{
  const u=await user();expect((await req(u,'email-change/request',{currentPassword:'incorrect-password',newEmail:v7()+'@example.com'})).statusCode).toBe(401);
  expect((await req(u,'email-change/request',{currentPassword:u.password,newEmail:v7()+'@example.com',userId:v7()})).statusCode).toBe(400);expect((await db.admin.query('SELECT * FROM auth_private.email_changes WHERE user_id=$1',[u.id])).rowCount).toBe(0);
 });
 it('binds challenges to the owner, expiry and latest request',async()=>{
  const a=await user(),b=await user(),first=await requestEmail(a),second=await requestEmail(a);
  expect((await req(b,'email-change/confirm',{token:second.token})).json().code).toBe('INVALID_EMAIL_CHANGE_TOKEN');expect((await req(a,'email-change/confirm',{token:first.token})).statusCode).toBe(400);
  await db.admin.query("UPDATE auth_private.email_changes SET created_at=now()-interval '1 hour',expires_at=now()-interval '1 second' WHERE user_id=$1",[a.id]);expect((await req(a,'email-change/confirm',{token:second.token})).statusCode).toBe(400);
 });
 it('invalidates pending challenges when the password changes',async()=>{
  const u=await user(),change=await requestEmail(u),replacement=randomBytes(24).toString('hex');await auth.changePassword(u.identity,u.password,replacement);const pair=await auth.login(u.email,replacement);u.token=pair.accessToken;
  expect((await req(u,'email-change/confirm',{token:change.token})).statusCode).toBe(400);
 });
 it('consumes an email token only once under concurrent confirmations',async()=>{
  const u=await user(),change=await requestEmail(u);const responses=await Promise.all([req(u,'email-change/confirm',{token:change.token}),req(u,'email-change/confirm',{token:change.token})]);expect(responses.filter(r=>r.statusCode===204)).toHaveLength(1);expect([400,401]).toContain(responses.find(r=>r.statusCode!==204)!.statusCode);
 });
 it('handles two accounts claiming the same address without exposing uniqueness errors',async()=>{
  const a=await user(),b=await user(),email=v7()+'@example.com',ca=await requestEmail(a,email),cb=await requestEmail(b,email);
  const responses=await Promise.all([req(a,'email-change/confirm',{token:ca.token}),req(b,'email-change/confirm',{token:cb.token})]);expect(responses.map(r=>r.statusCode).sort()).toEqual([204,400]);expect(responses.find(r=>r.statusCode===400)!.json().code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
 });
 it('retries encrypted email delivery and removes token payload after successful send',async()=>{
  const u=await user(),email=v7()+'@example.com';expect((await req(u,'email-change/request',{currentPassword:u.password,newEmail:email})).statusCode).toBe(202);
  const rows=(await db.admin.query('SELECT payload_encrypted FROM auth_private.account_outbox WHERE user_id=$1',[u.id])).rows;expect(JSON.stringify(rows)).not.toContain(email);mail.fail=true;expect(await account.deliverOne()).toBe('RETRY');mail.fail=false;await db.admin.query('UPDATE auth_private.account_outbox SET available_at=now()');await drain();
  expect(mail.messages.filter(m=>m.kind==='confirm-email-change')).toHaveLength(1);expect((await db.admin.query('SELECT payload_encrypted FROM auth_private.account_outbox WHERE user_id=$1',[u.id])).rows.every(r=>r.payload_encrypted===null)).toBe(true);
 });
 it('cancels stale mailbox verification and old-address pending invitations after email change',async()=>{
  const u=await user(),psych=await user('PSYCHOLOGIST'),inv=v7();await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[inv,psych.id,u.email,hashRefreshToken(v7())]);await db.admin.query('UPDATE app.users SET email_verified_at=NULL WHERE id=$1',[u.id]);await care.verification.request(u.identity);await care.mail.deliverOne();const oldToken=mail.messages.findLast(m=>m.kind==='verify-email')!.token;
  const change=await requestEmail(u);expect((await req(u,'email-change/confirm',{token:change.token})).statusCode).toBe(204);const pair=await auth.login(change.email,u.password),verified=await auth.authenticate('Bearer '+pair.accessToken);
  await expect(care.verification.confirm(verified.identity,oldToken)).rejects.toMatchObject({code:'INVALID_VERIFICATION_TOKEN'});expect((await db.admin.query('SELECT status FROM app.invitations WHERE id=$1',[inv])).rows[0].status).toBe('CANCELED');
 });
 it('exports only the patient data, including retained soft-deleted text, without storage keys or credentials',async()=>{
  const a=await user(),b=await user(),psych=await user('PSYCHOLOGIST');await link(psych,a);const own=await record(a),other=await record(b,'OTHER PATIENT SECRET'),note=await items.text(a.identity,'OWN SESSION SECRET');await items.remove(a.identity,note.id,{expectedVersion:note.version});await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych.id]);const audio=await items.audio(a.identity,wav(1));
  const r=await req(a,'data-export',{currentPassword:a.password});expect(r.statusCode,r.body).toBe(200);expect(r.headers['content-disposition']).toContain('acolira-meus-dados.json');expect(r.headers['cache-control']).toBe('private, no-store');const data=r.json();expect(data.account.id).toBe(a.id);expect(data.emotionalRecords.map((v:{id:string})=>v.id)).toEqual([own.id]);expect(data.sessionItems.find((v:{id:string})=>v.id===note.id)).toMatchObject({content:'OWN SESSION SECRET',deleted_at:expect.any(String)});expect(data.sessionItems.find((v:{id:string})=>v.id===audio.id).audio_duration_seconds).toBe(1);
  for(const forbidden of [b.id,other.id,'OTHER PATIENT SECRET','password_hash','refresh_tokens','audio_storage_key','session-audio/','request_encrypted','wrapped'])expect(r.body).not.toContain(forbidden);
  expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE actor_user_id=$1 AND action='PERSONAL_DATA_EXPORTED'",[a.id])).rowCount).toBe(1);
 });
 it('exports library answers with the original definitions and patient-owned history after relationship end',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST'),relationship=await link(psych,a);await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '1 month' WHERE psychologist_id=$1",[psych.id]);await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[psych.id]);
  const def=(await tools.catalog(psych.identity,true)).find(d=>d.definition.code==='TCC-001')!;const assigned=await tools.assign(psych.identity,a.id,{toolVersionId:def.toolVersionId,customInstruction:'PERSONAL INSTRUCTION',configuration:{},allowReuse:true},v7());
  const session=await tools.start(a.identity,{toolVersionId:def.toolVersionId,assignmentId:assigned.id},v7());
  const step=def.definition.steps.find(s=>s.key==='01')!;await tools.save(a.identity,session.id,{revision:0,answers:[{stepId:step.id,value:'PRIVATE THOUGHT EXPORT'}]},v7());await care.relationships.end(a.identity,relationship);
  const r=await req(a,'data-export',{currentPassword:a.password});expect(r.statusCode,r.body).toBe(200);expect(r.json().answers).toEqual(expect.arrayContaining([expect.objectContaining({value:'PRIVATE THOUGHT EXPORT'})]));expect(r.json().toolSessions[0].configurationSnapshot.customInstruction).toBe('PERSONAL INSTRUCTION');expect(r.json().toolDefinitions[0].definition.code).toBe('TCC-001');
 });
 it('exports only the holder own product feedback, decrypted, with no triage data or other users',async()=>{
  const feedback=new FeedbackService(db.runtime,crypto),a=await user(),b=await user(),empty=await user(),psych=await user('PSYCHOLOGIST');await link(psych,a);
  const a1=await feedback.submit(a.identity,{category:'BUG',message:'RELATO A1 SECRETO',route:'/home',clientVersion:'1.2.3',contactAllowed:true}),a2=await feedback.submit(a.identity,{category:'POSITIVE',message:'RELATO A2',contactAllowed:false});
  await feedback.submit(b.identity,{category:'OTHER',message:'RELATO DE B ALHEIO',contactAllowed:false});await feedback.submit(psych.identity,{category:'SUGGESTION',message:'RELATO DA PSICOLOGA VINCULADA',contactAllowed:true});
  await db.admin.query("UPDATE app.product_feedback SET status='REVIEWING' WHERE id=$1",[a1.id]);
  const r=await req(a,'data-export',{currentPassword:a.password});expect(r.statusCode,r.body).toBe(200);expect(r.headers['cache-control']).toBe('private, no-store');const data=r.json();
  expect(data.productFeedback).toHaveLength(2);expect(data.productFeedback.map((v:{id:string})=>v.id)).toEqual([a1.id,a2.id]);
  expect(data.productFeedback[0]).toEqual({id:a1.id,category:'BUG',status:'REVIEWING',route:'/home',client_version:'1.2.3',contact_allowed:true,message:'RELATO A1 SECRETO',created_at:expect.any(String),updated_at:expect.any(String)});
  expect(data.productFeedback[1]).toMatchObject({id:a2.id,category:'POSITIVE',status:'NEW',route:null,client_version:null,contact_allowed:false,message:'RELATO A2'});
  expect(r.body).not.toContain('ALHEIO');expect(r.body).not.toContain('PSICOLOGA');expect(r.body).not.toContain('user_id');expect(r.body).not.toContain('message_encrypted');
  const rb=await req(b,'data-export',{currentPassword:b.password});expect(rb.json().productFeedback.map((v:{message:string})=>v.message)).toEqual(['RELATO DE B ALHEIO']);expect(rb.body).not.toContain('RELATO A');
  const re=await req(empty,'data-export',{currentPassword:empty.password});expect(re.statusCode).toBe(200);expect(re.json().productFeedback).toEqual([]);
  // Banco: a função só devolve as linhas do ator; psicóloga ativa lê as próprias; leitura direta da tabela segue negada.
  expect((await withIdentity(db.runtime,psych.identity,c=>c.query('SELECT message_encrypted FROM care_api.export_own_product_feedback()'))).rowCount).toBe(1);
  await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT 1 FROM app.product_feedback'))).rejects.toMatchObject({code:'42501'});
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[psych.id]);expect((await withIdentity(db.runtime,psych.identity,c=>c.query('SELECT 1 FROM care_api.export_own_product_feedback()'))).rowCount).toBe(0);
 });
 it.each(['PSYCHOLOGIST','ADMIN'] as const)('%s export: only ADMIN is denied (psychologist now exports own data); protected challenge/outbox tables stay hidden',async role=>{
  let u:User;if(role==='PSYCHOLOGIST')u=await user(role);else{const email=v7()+'@example.com',password=randomBytes(24).toString('hex'),provisioned=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Admin'});const secret=new URL(provisioned.otpauthUri).searchParams.get('secret')!,login=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email,password,code:totp(secret,Math.floor(Date.now()/30000))}});expect(login.statusCode,login.body).toBe(200);const verified=await auth.authenticate('Bearer '+login.json().accessToken);u={id:verified.identity.userId,email,password,token:login.json().accessToken,refreshToken:login.json().refreshToken,identity:{...verified.identity,sessionId:verified.sessionId}};}
  expect((await req(u,'data-export',{currentPassword:u.password})).statusCode).toBe(role==='ADMIN'?403:200);if(role==='ADMIN')expect((await close(u)).statusCode).toBe(403);
  for(const table of ['email_changes','account_outbox','account_closures'])await expect(withIdentity(db.runtime,u.identity,c=>c.query('SELECT * FROM auth_private.'+table))).rejects.toMatchObject({code:'42501'});
 });
 it('requires fresh password and rejects export ownership override',async()=>{
  const u=await user();expect((await req(u,'data-export',{currentPassword:'wrong'})).statusCode).toBe(401);expect((await req(u,'data-export',{currentPassword:u.password,patientId:v7()})).statusCode).toBe(400);
 });
 it('fails export atomically on invalid ciphertext without leaking partial content or committing its audit',async()=>{
  const u=await user(),r=await record(u);await db.admin.query("UPDATE app.emotional_records SET context_encrypted='{}' WHERE id=$1",[r.id]);const result=await req(u,'data-export',{currentPassword:u.password});expect(result.statusCode).toBe(500);expect(result.body).not.toContain('PATIENT PRIVATE');expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE actor_user_id=$1 AND action='PERSONAL_DATA_EXPORTED'",[u.id])).rowCount).toBe(0);
 });
 it('rejects an oversized export explicitly instead of silently truncating the patient history',async()=>{
  const u=await user();await db.admin.query("INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at,context_tags,context_analysis_allowed) SELECT ('01990000-0000-7000-8000-'||lpad(i::text,12,'0'))::uuid,$1,'01996c00-0000-7000-8000-000000000001',3,now(),ARRAY['OTHER'],true FROM generate_series(1,10001) i",[u.id]);
  const result=await req(u,'data-export',{currentPassword:u.password});expect(result.statusCode,result.body).toBe(413);expect(result.json().code).toBe('EXPORT_TOO_LARGE');expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE actor_user_id=$1 AND action='PERSONAL_DATA_EXPORTED'",[u.id])).rowCount).toBe(0);
 },30000);
 it('leases messages exclusively across concurrent worker instances',async()=>{
  const u=await user();expect((await req(u,'email-change/request',{currentPassword:u.password,newEmail:v7()+'@example.com'})).statusCode).toBe(202);
  const outcomes=await Promise.all([account.deliverOne(),account.deliverOne(),account.deliverOne()]);expect(outcomes.filter(v=>v==='DELIVERED')).toHaveLength(2);expect(outcomes.filter(v=>v==='EMPTY')).toHaveLength(1);expect(mail.messages.filter(m=>m.kind==='confirm-email-change')).toHaveLength(1);
 });
 it('deactivates a patient, revokes access and relationships, preserves content and prevents generic admin reopening',async()=>{
  const a=await user(),psych=await user('PSYCHOLOGIST'),relationship=await link(psych,a),r=await record(a);await care.relationships.setConsent(a.identity,relationship,'ALL_HISTORY');const response=await close(a);expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({status:'DEACTIVATED',dataDisposition:'RETAINED_PENDING_POLICY'});await drain();expect(mail.messages.some(m=>m.kind==='account-closed')).toBe(true);
  await expect(auth.authenticate('Bearer '+a.token)).rejects.toMatchObject({statusCode:401});await expect(auth.refresh(a.refreshToken)).rejects.toMatchObject({statusCode:401});await expect(auth.login(a.email,a.password)).rejects.toMatchObject({statusCode:401});await expect(care.records.shared(psych.identity,a.id,{limit:10,offset:0})).rejects.toMatchObject({statusCode:404});
  expect((await db.admin.query('SELECT context_encrypted,deleted_at FROM app.emotional_records WHERE id=$1',[r.id])).rows[0]).toMatchObject({context_encrypted:expect.any(Object),deleted_at:null});expect((await db.admin.query('SELECT status FROM app.psychologist_patient_relationships WHERE id=$1',[relationship])).rows[0].status).toBe('REVOKED');await expect(db.admin.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[a.id])).rejects.toMatchObject({code:'23514'});
 });
 it('requires explicit deactivation and retention acknowledgement',async()=>{
  const u=await user();expect((await req(u,'close-account',{currentPassword:u.password,confirmDeactivation:true})).statusCode).toBe(400);expect((await req(u,'close-account',{currentPassword:'wrong',confirmDeactivation:true,acknowledgeDataRetention:true})).statusCode).toBe(401);expect((await auth.me(u.identity)).id).toBe(u.id);
 });
 it('blocks professional closure with paid obligations without changing billing',async()=>{
  const u=await user('PSYCHOLOGIST');await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL'),status='ACTIVE',amount=4990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '1 month' WHERE psychologist_id=$1",[u.id]);const r=await close(u);expect(r.statusCode).toBe(409);expect(r.json().code).toBe('ACCOUNT_HAS_BILLING_OBLIGATIONS');expect((await db.admin.query('SELECT status FROM app.users WHERE id=$1',[u.id])).rows[0].status).toBe('ACTIVE');
 });
 it('allows trial professional deactivation and preserves the patient independent account',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user();await link(psych,patient);const r=await record(patient);expect((await close(psych)).statusCode).toBe(200);expect((await care.records.get(patient.identity,r.id)).id).toBe(r.id);await expect(auth.authenticate('Bearer '+patient.token)).resolves.toHaveProperty('sessionId');
 });
});
