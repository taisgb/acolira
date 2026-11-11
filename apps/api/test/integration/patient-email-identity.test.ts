import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {AccountService} from '../../src/modules/account/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {GoalService} from '../../src/modules/goals/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import type {EmailDelivery,EmailMessage} from '../../src/infrastructure/email/service.js';
import type {Identity} from '../../src/security/authentication.js';

// Patient email is an attribute of ONE stable account (same app.users.id), never an identifier of a slot,
// relationship, consent or clinical record. Reuses the verified flow (auth_api.request/confirm_email_change).
// Case (g), two accounts racing for the same new address, is already covered by account.test.ts:
// "handles two accounts claiming the same address without exposing uniqueness errors".
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Mail implements EmailDelivery {messages:EmailMessage[]=[];async send(m:EmailMessage){this.messages.push(m);}}
const mail=new Mail();
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,account:AccountService,items:SessionItemService,goals:GoalService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;password:string;token:string;refreshToken:string;identity:Identity};
const emotionId='01996c00-0000-7000-8000-000000000001';
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);account=new AccountService(db.runtime,auth,crypto,mail);care=createCareServices(db.runtime,config,crypto,mail);items=new SessionItemService(db.runtime,crypto,null);goals=new GoalService(db.runtime,crypto);});
beforeEach(async()=>{mail.messages=[];await db.admin.query('TRUNCATE auth_private.account_outbox,care_private.mail_outbox');app=await buildApp(config,{auth,account,care,sessionItems:items,goals,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});
afterAll(async()=>{await db.close();});

async function session(email:string,password:string){const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);return {token:pair.accessToken,refreshToken:pair.refreshToken,identity:{...verified.identity,sessionId:verified.sessionId} as Identity,id:verified.identity.userId};}
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT',email=v7()+'@example.com'):Promise<User>{const password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Identity fixture'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);return {id:verified.identity.userId,email,password,token:pair.accessToken,refreshToken:pair.refreshToken,identity:{...verified.identity,sessionId:verified.sessionId}};}
const me=(u:User,route:string,payload:object)=>app.inject({method:'POST',url:'/api/v1/me/'+route,headers:{authorization:'Bearer '+u.token},payload});
const call=(token:string,method:'GET'|'POST',url:string,payload?:object)=>app.inject({method,url:'/api/v1'+url,headers:{authorization:'Bearer '+token},...(payload?{payload}:{})});
async function drainAccount(){for(let n=0;n<20;n++){const o=await account.deliverOne();if(o==='EMPTY')return;if(o==='RETRY')throw Error('retry');}throw Error('unbounded');}
/** Full verified flow through HTTP; returns the same user re-authenticated under the new address. */
async function changeEmail(u:User,newEmail=v7()+'@example.com'):Promise<User>{
  const r=await me(u,'email-change/request',{currentPassword:u.password,newEmail});expect(r.statusCode,r.body).toBe(202);await drainAccount();
  const token=mail.messages.findLast(m=>m.kind==='confirm-email-change'&&m.to===newEmail)!.token;
  const c=await me(u,'email-change/confirm',{token});expect(c.statusCode,c.body).toBe(204);await drainAccount();
  return {...u,email:newEmail,...(await session(newEmail,u.password))};
}
async function invite(psych:User,email:string){const created=await care.invitations.create(psych.identity,email);expect(await care.mail.deliverOne()).toBe('DELIVERED');return {id:created.id,token:mail.messages.findLast(m=>m.kind==='invitation'&&m.to===email)!.token};}
async function accept(patient:User,token:string){return call(patient.token,'POST','/invitations/accept',{token});}
async function linkVia(psych:User,patient:User){const inv=await invite(psych,patient.email),r=await accept(patient,inv.token);expect(r.statusCode,r.body).toBe(201);return r.json().id as string;}
const activeSlots=async(psychId:string)=>Number((await db.admin.query("SELECT count(*) AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND status='ACTIVE'",[psychId])).rows[0].n);
const limitOf=async(psychId:string)=>Number((await db.admin.query('SELECT billing_private.patient_limit($1) AS n',[psychId])).rows[0].n);
const usersWith=async(email:string)=>Number((await db.admin.query('SELECT count(*) AS n FROM app.users WHERE lower(btrim(email))=$1',[email.trim().toLowerCase()])).rows[0].n);
const totalUsers=async()=>Number((await db.admin.query('SELECT count(*) AS n FROM app.users')).rows[0].n);
const rank=(a:{id:string}[])=>a.map(x=>x.id).sort();

/** Patient with ACTIVE link to an ADVANCED-plan psychologist, consent, record, session item and accepted goal. */
async function clinicalFixture(){
  const psych=await user('PSYCHOLOGIST'),patient=await user();
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED') WHERE psychologist_id=$1",[psych.id]);
  const relationship=await linkVia(psych,patient);await care.relationships.setConsent(patient.identity,relationship,'ALL_HISTORY');
  const rec=await care.records.create(patient.identity,{contextTags:['WORK'],emotionId,intensity:3,occurredAt:new Date(Date.now()+1000).toISOString(),context:'REGISTRO-ANTES-DA-TROCA'});
  const item=await items.text(patient.identity,'ITEM-ANTES-DA-TROCA');
  const goal=await goals.create(psych.identity,patient.id,{title:'Objetivo combinado',measurement:'Minutos',unit:'minutos',baseline:0,target:15});
  await goals.status(patient.identity,goal.id,{status:'ACTIVE',expectedVersion:1});
  return {psych,patient,relationship,rec,item,goal};
}
const psychView=async(psych:User,patientId:string)=>({
  records:await care.records.shared(psych.identity,patientId,{limit:30,offset:0}) as {id:string;context?:string}[],
  items:await items.shared(psych.identity,patientId,30,0) as {id:string;content?:string}[],
  goals:await goals.list(psych.identity,patientId) as {id:string;title?:string}[],
});

describe.sequential('patient email change keeps one stable identity, links and slots',()=>{
 it('(a) keeps the same user id, logs in only with the new address and revokes every previous session',async()=>{
  const p=await user(),second=await session(p.email,p.password),next=await changeEmail(p);
  expect(next.id).toBe(p.id);expect((await auth.me(next.identity)).id).toBe(p.id);expect((await auth.me(next.identity)).email).toBe(next.email);
  const rows=(await db.admin.query('SELECT id,role,status,email FROM app.users WHERE id=$1',[p.id])).rows;expect(rows).toEqual([{id:p.id,role:'PATIENT',status:'ACTIVE',email:next.email}]);
  expect(await usersWith(p.email)).toBe(0);
  await expect(auth.login(p.email,p.password)).rejects.toMatchObject({statusCode:401});
  expect((await auth.login(next.email,p.password)).accessToken).toBeTruthy();
  await expect(auth.authenticate('Bearer '+p.token)).rejects.toMatchObject({statusCode:401});await expect(auth.authenticate('Bearer '+second.token)).rejects.toMatchObject({statusCode:401});await expect(auth.refresh(p.refreshToken)).rejects.toMatchObject({statusCode:401});
  expect((await db.admin.query("SELECT action FROM app.audit_logs WHERE actor_user_id=$1 AND action IN ('EMAIL_CHANGE_REQUESTED','EMAIL_CHANGED') ORDER BY action",[p.id])).rows.map(r=>r.action)).toEqual(['EMAIL_CHANGED','EMAIL_CHANGE_REQUESTED']);
 });
 it('(a) a patient still needs the current password and a valid token: no challenge for a wrong password, no change for a forged token',async()=>{
  const p=await user();
  expect((await me(p,'email-change/request',{currentPassword:'incorrect-password',newEmail:v7()+'@example.com'})).statusCode).toBe(401);
  expect((await db.admin.query('SELECT 1 FROM auth_private.email_changes WHERE user_id=$1',[p.id])).rowCount).toBe(0);
  const forged=await me(p,'email-change/confirm',{token:randomBytes(32).toString('base64url')});expect(forged.statusCode).toBe(400);expect(forged.json().code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
  expect((await db.admin.query('SELECT email FROM app.users WHERE id=$1',[p.id])).rows[0].email).toBe(p.email);
 });
 it('(b)(c) keeps relationship, consent, record, session item and goal, the psychologist reads the same data, and the slot count is unchanged',async()=>{
  const f=await clinicalFixture(),other=await user(),otherLink=await linkVia(f.psych,other);
  const before={view:await psychView(f.psych,f.patient.id),slots:await activeSlots(f.psych.id),rel:(await db.admin.query('SELECT id,psychologist_id,status,started_at,history_access_from FROM app.psychologist_patient_relationships WHERE patient_id=$1',[f.patient.id])).rows,consent:(await db.admin.query('SELECT id,scope,revoked_at FROM app.consents WHERE relationship_id=$1 ORDER BY id',[f.relationship])).rows};
  expect(before.view.records.map(r=>r.id)).toContain(f.rec.id);expect(before.view.items.map(i=>i.id)).toContain(f.item.id);expect(before.view.goals.map(g=>g.id)).toContain(f.goal.id);expect(otherLink).toBeTruthy();
  const next=await changeEmail(f.patient);
  const after={view:await psychView(f.psych,f.patient.id),slots:await activeSlots(f.psych.id),rel:(await db.admin.query('SELECT id,psychologist_id,status,started_at,history_access_from FROM app.psychologist_patient_relationships WHERE patient_id=$1',[f.patient.id])).rows,consent:(await db.admin.query('SELECT id,scope,revoked_at FROM app.consents WHERE relationship_id=$1 ORDER BY id',[f.relationship])).rows};
  expect(after.rel).toEqual(before.rel);expect(after.rel[0]).toMatchObject({status:'ACTIVE',psychologist_id:f.psych.id});expect(after.consent).toEqual(before.consent);expect(after.consent).toHaveLength(1);expect(after.consent[0].revoked_at).toBeNull();
  expect(rank(after.view.records)).toEqual(rank(before.view.records));expect(rank(after.view.items)).toEqual(rank(before.view.items));expect(rank(after.view.goals)).toEqual(rank(before.view.goals));
  expect(after.view.records.find(r=>r.id===f.rec.id)).toMatchObject({context:'REGISTRO-ANTES-DA-TROCA'});expect(after.view.items.find(i=>i.id===f.item.id)).toMatchObject({content:'ITEM-ANTES-DA-TROCA'});
  // Slots: identical count (same psychologist_id counter used by the plan limit) before and after.
  expect(before.slots).toBe(2);expect(after.slots).toBe(before.slots);
  // Patient keeps reading its own data under the new address; no row was duplicated or re-owned.
  expect((await care.records.get(next.identity,f.rec.id)).id).toBe(f.rec.id);expect((await items.get(next.identity,f.item.id)).id).toBe(f.item.id);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM app.emotional_records WHERE patient_id=$1',[f.patient.id])).rows[0].n)).toBe(1);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM app.session_items WHERE patient_id=$1',[f.patient.id])).rows[0].n)).toBe(1);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM app.care_goals WHERE patient_id=$1',[f.patient.id])).rows[0].n)).toBe(1);
 });
 it('(c) neither frees nor occupies a vaga: a psychologist at the plan limit stays at the limit after the patient changes email',async()=>{
  const psych=await user('PSYCHOLOGIST'),lim=await limitOf(psych.id),patient=await user();await linkVia(psych,patient);
  for(let n=1;n<lim;n++)await linkVia(psych,await user());
  expect(await activeSlots(psych.id)).toBe(lim);await expect(care.invitations.create(psych.identity,v7()+'@example.com')).rejects.toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  const next=await changeEmail(patient);
  expect(await activeSlots(psych.id)).toBe(lim);await expect(care.invitations.create(psych.identity,v7()+'@example.com')).rejects.toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  // The patient's new address is not a second slot request either: it is recognised as the already-linked patient.
  await expect(care.invitations.create(psych.identity,next.email)).rejects.toMatchObject({code:'RELATIONSHIP_ALREADY_ACTIVE'});
  expect(await activeSlots(psych.id)).toBe(lim);
 });
 it('(d) a repeated invitation from the same psychologist to the already-linked patient (new address) creates no second relationship',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user(),rel=await linkVia(psych,patient),next=await changeEmail(patient);
  const pending=Number((await db.admin.query("SELECT count(*) AS n FROM app.invitations WHERE psychologist_id=$1 AND status='PENDING'",[psych.id])).rows[0].n);
  await expect(care.invitations.create(psych.identity,next.email)).rejects.toMatchObject({code:'RELATIONSHIP_ALREADY_ACTIVE',statusCode:409});
  await expect(care.invitations.create(psych.identity,'  '+next.email.toUpperCase()+' ')).rejects.toMatchObject({code:'RELATIONSHIP_ALREADY_ACTIVE'});
  expect(Number((await db.admin.query("SELECT count(*) AS n FROM app.invitations WHERE psychologist_id=$1 AND status='PENDING'",[psych.id])).rows[0].n)).toBe(pending);
  const rels=(await db.admin.query('SELECT id,status FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2',[psych.id,patient.id])).rows;expect(rels).toEqual([{id:rel,status:'ACTIVE'}]);expect(await activeSlots(psych.id)).toBe(1);
 });
 it('(e) a patient linked to psychologist A accepts B\'s invitation on the SAME account: 2 links, 1 slot each, no new user, and B reads nothing before acceptance',async()=>{
  const a=await user('PSYCHOLOGIST'),b=await user('PSYCHOLOGIST'),patient=await user();
  const relA=await linkVia(a,patient);await care.relationships.setConsent(patient.identity,relA,'ALL_HISTORY');
  const next=await changeEmail(patient),oldRecord=await care.records.create(next.identity,{contextTags:['WORK'],emotionId,intensity:2,occurredAt:new Date(Date.now()+1000).toISOString(),context:'ANTES-DE-B'});
  const users=await totalUsers(),inv=await invite(b,next.email);
  // Knowing/inviting the e-mail grants B nothing.
  await expect(care.records.shared(b.identity,patient.id,{limit:30,offset:0})).rejects.toMatchObject({statusCode:404});
  await expect(items.shared(b.identity,patient.id,30,0)).rejects.toMatchObject({statusCode:404});await expect(goals.list(b.identity,patient.id)).rejects.toMatchObject({statusCode:403});
  expect(await activeSlots(b.id)).toBe(0);expect((await db.admin.query("SELECT status FROM app.invitations WHERE id=$1",[inv.id])).rows[0].status).toBe('PENDING');
  const r=await accept(next,inv.token);expect(r.statusCode,r.body).toBe(201);
  expect(await totalUsers()).toBe(users);expect(await usersWith(next.email)).toBe(1);
  const links=(await db.admin.query("SELECT psychologist_id FROM app.psychologist_patient_relationships WHERE patient_id=$1 AND status='ACTIVE' ORDER BY psychologist_id",[patient.id])).rows.map(x=>x.psychologist_id);expect(links).toEqual([a.id,b.id].sort());
  expect(await activeSlots(a.id)).toBe(1);expect(await activeSlots(b.id)).toBe(1);
  // B only sees what is shared after its own link; A keeps its view; B has no consent over pre-existing history.
  const newer=await care.records.create(next.identity,{contextTags:['WORK'],emotionId,intensity:4,occurredAt:new Date(Date.now()+2000).toISOString(),context:'DEPOIS-DE-B'});
  const bView=(await care.records.shared(b.identity,patient.id,{limit:30,offset:0})).map((x:{id:string})=>x.id);expect(bView).not.toContain(oldRecord.id);expect(bView).toContain(newer.id);
  expect((await care.records.shared(a.identity,patient.id,{limit:30,offset:0})).map((x:{id:string})=>x.id)).toEqual(expect.arrayContaining([oldRecord.id,newer.id]));
 });
 it('(f) cannot change to another account\'s address (any case/spacing): indistinguishable from a free address, no duplicate email, no mail',async()=>{
  const a=await user(),b=await user(),c=await user(),free=v7()+'@example.com';
  const occupied=await me(a,'email-change/request',{currentPassword:a.password,newEmail:'  '+b.email.toUpperCase()+' '});
  const occupied2=await me(a,'email-change/request',{currentPassword:a.password,newEmail:b.email});
  const freeResp=await me(c,'email-change/request',{currentPassword:c.password,newEmail:free});
  for(const r of [occupied,occupied2])expect([r.statusCode,r.body,r.headers['content-type'],r.headers['content-length']]).toEqual([freeResp.statusCode,freeResp.body,freeResp.headers['content-type'],freeResp.headers['content-length']]);
  expect(freeResp.statusCode).toBe(202);
  expect((await db.admin.query('SELECT 1 FROM auth_private.email_changes WHERE user_id=$1 AND used_at IS NULL',[a.id])).rowCount).toBe(0);
  await drainAccount();expect(mail.messages.some(m=>m.kind==='confirm-email-change'&&m.to===b.email)).toBe(false);
  // Even if a stale challenge existed, the database refuses duplicate/non-normalised addresses.
  await expect(db.admin.query('UPDATE app.users SET email=$1 WHERE id=$2',[b.email,a.id])).rejects.toMatchObject({code:'23505'});
  await expect(db.admin.query('UPDATE app.users SET email=$1 WHERE id=$2',[b.email.toUpperCase(),a.id])).rejects.toMatchObject({code:'23514'});
  expect((await db.admin.query('SELECT email FROM app.users WHERE id=$1',[a.id])).rows[0].email).toBe(a.email);
  expect((await db.admin.query('SELECT lower(btrim(email)) AS e,count(*) AS n FROM app.users GROUP BY 1 HAVING count(*)>1')).rowCount).toBe(0);
 });
 it('(f) registering an existing address (any case/spacing) creates no second account and does not touch the original',async()=>{
  const b=await user(),before=await totalUsers(),original=(await db.admin.query('SELECT id,role,display_name FROM app.users WHERE id=$1',[b.id])).rows[0];
  const fresh=await app.inject({method:'POST',url:'/api/v1/auth/register',remoteAddress:'192.0.2.10',payload:{email:v7()+'@example.com',password:randomBytes(24).toString('hex'),role:'PATIENT',displayName:'Nova'}});
  const responses=[];for(const [i,email] of [b.email.toUpperCase(),'  '+b.email+'  '].entries())responses.push(await app.inject({method:'POST',url:'/api/v1/auth/register',remoteAddress:'192.0.2.'+(20+i),payload:{email,password:randomBytes(24).toString('hex'),role:'PSYCHOLOGIST',displayName:'Intruso'}}));
  for(const r of responses)expect([r.statusCode,r.body]).toEqual([fresh.statusCode,fresh.body]);
  expect(await totalUsers()).toBe(before+1);expect(await usersWith(b.email)).toBe(1);
  expect((await db.admin.query('SELECT id,role,display_name FROM app.users WHERE id=$1',[b.id])).rows[0]).toEqual(original);
  expect((await auth.login(b.email,b.password)).accessToken).toBeTruthy();
 });
 it('(h) a PENDING invitation addressed to the NEW address (issued before the change) is accepted by the same account without creating another',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user(),target=v7()+'@example.com',inv=await invite(psych,target);
  const next=await changeEmail(patient,target),users=await totalUsers();
  expect((await db.admin.query('SELECT status FROM app.invitations WHERE id=$1',[inv.id])).rows[0].status).toBe('PENDING');
  const r=await accept(next,inv.token);expect(r.statusCode,r.body).toBe(201);
  expect(await totalUsers()).toBe(users);expect(await usersWith(target)).toBe(1);
  expect((await db.admin.query("SELECT patient_id,status FROM app.psychologist_patient_relationships WHERE psychologist_id=$1",[psych.id])).rows).toEqual([{patient_id:patient.id,status:'ACTIVE'}]);
 });
 it('invitations to the OLD address are cancelled on change, so the old address cannot be used to link the account afterwards',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user(),inv=await invite(psych,patient.email),next=await changeEmail(patient);
  expect((await db.admin.query('SELECT status FROM app.invitations WHERE id=$1',[inv.id])).rows[0].status).toBe('CANCELED');
  const r=await accept(next,inv.token);expect(r.statusCode).toBeGreaterThanOrEqual(400);expect(await activeSlots(psych.id)).toBe(0);
 });
});
