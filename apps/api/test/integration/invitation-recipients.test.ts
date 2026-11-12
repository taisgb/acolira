import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,afterAll,beforeEach,afterEach,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {AdminService} from '../../src/modules/admin/service.js';
import {provisionAdmin} from '../../src/modules/admin/provision.js';
import {totp} from '../../src/modules/admin/totp.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {createCareServices} from '../../src/modules/care/services.js';
import type {EmailMessage} from '../../src/infrastructure/email/service.js';
import {buildApp} from '../../src/app.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import {assertDatabaseSecurity} from '../../src/infrastructure/database/security.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password='Synthetic-password-2026';
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,admin:AdminService,app:Awaited<ReturnType<typeof buildApp>>;
const messages:EmailMessage[]=[];
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async m=>{messages.push(m);}});});
beforeEach(async()=>{await db.admin.query('TRUNCATE care_private.mail_outbox');messages.length=0;app=await buildApp(config,{auth,care,admin,checkDatabase:()=>assertDatabaseSecurity(db.runtime)});});
afterEach(async()=>{await app.close();});
afterAll(async()=>{if(db){await db.admin.query('TRUNCATE care_private.mail_outbox');await db.admin.query("DELETE FROM app.invitations WHERE invitation_type='BETA'");await db.close();}});
async function user(role:'PATIENT'|'PSYCHOLOGIST',email=`${v7()}@example.test`){await auth.register({email,password,role,displayName:'Marina Souza'});const pair=await auth.login(email,password);const actor=(await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[actor.userId]);return {actor,pair,email};}
async function adminUser(){const a=await provisionAdmin(db.migrator,crypto,{mode:'create',email:`${v7()}@example.test`,password,displayName:'Operação'});const secret=new URL(a.otpauthUri).searchParams.get('secret')!;const email=(await db.admin.query('SELECT email FROM app.users WHERE id=$1',[a.userId])).rows[0].email as string;const pair=await admin.login(email,password,totp(secret,Math.floor(Date.now()/30000)));return (await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;}
async function invitation(type:'PATIENT'|'BETA'='PATIENT',email=`${v7()}@example.test`){const creator=type==='PATIENT'?(await user('PSYCHOLOGIST')).actor:await adminUser();const result=type==='PATIENT'?await care.invitations.create(creator,email):await care.invitations.createBeta(creator,email);expect(await care.mail.deliverOne()).toBe('DELIVERED');const token=messages.findLast(m=>m.to===email)!.token;return {token,email,id:result.id,creator};}
const post=(url:string,payload:Record<string,unknown>,token?:string)=>app.inject({method:'POST',url:'/api/v1'+url,payload,headers:token?{authorization:`Bearer ${token}`}:{}});

it('consolidates case-insensitive recipients, cancellation and subsequent sending without losing attempts',async()=>{
 const p=await user('PSYCHOLOGIST'),email=`${v7()}@example.test`;
 const first=await care.invitations.create(p.actor,`  ${email.toUpperCase()}  `);
 const list=async()=>{const r=await app.inject({method:'GET',url:'/api/v1/invitations',headers:{authorization:`Bearer ${p.pair.accessToken}`}});expect(r.statusCode,r.body).toBe(200);return r.json();};
 expect(await list()).toMatchObject([{id:first.id,email,status:'PENDING',patientId:null}]);
 await care.invitations.cancel(p.actor,first.id);
 const canceled=await list();expect(canceled[0].status).toBe('CANCELED');expect(Date.parse(canceled[0].updatedAt)).toBeGreaterThanOrEqual(Date.parse(canceled[0].createdAt));
 const second=await care.invitations.create(p.actor,email);
 expect(await list()).toMatchObject([{id:second.id,email,status:'PENDING'}]);expect((await list()).length).toBe(1);
 expect((await db.admin.query('SELECT count(*)::int AS n FROM app.invitations WHERE psychologist_id=$1',[p.actor.userId])).rows[0].n).toBe(2);
 expect(JSON.stringify(await list())).not.toMatch(/token|hash|suggested/);
});
it('expires the latest attempt and replaces its visible row on a new send',async()=>{
 const p=await user('PSYCHOLOGIST'),email=`${v7()}@example.test`,first=await care.invitations.create(p.actor,email);
 await db.admin.query("UPDATE app.invitations SET created_at=now()-interval '2 days',updated_at=NULL,expires_at=now()-interval '1 day' WHERE id=$1",[first.id]);
 const rows=await care.invitations.list(p.actor,{limit:20,offset:0});expect(rows).toMatchObject([{status:'EXPIRED'}]);expect(rows[0]!.updatedAt).toBe(rows[0]!.expiresAt);
 const second=await care.invitations.create(p.actor,email);expect(await care.invitations.list(p.actor,{limit:20,offset:0})).toMatchObject([{id:second.id,status:'PENDING'}]);
});
it('filters, searches and paginates unique emails under the requesting professional only',async()=>{
 const p=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST');
 for(const suffix of ['alpha','beta','gamma']){
  const email=`${suffix}@example.test`;const first=await care.invitations.create(p.actor,email);await care.invitations.cancel(p.actor,first.id);await care.invitations.create(p.actor,email);
 }
 const foreign=await care.invitations.create(other.actor,'alpha@example.test');
 const list=(query:string)=>app.inject({method:'GET',url:`/api/v1/invitations?${query}`,headers:{authorization:`Bearer ${p.pair.accessToken}`}});
 const a=(await list('limit=2&offset=0&sort=OLDEST')).json();const b=(await list('limit=2&offset=2&sort=OLDEST')).json();
 expect(a).toHaveLength(2);expect(b).toHaveLength(1);expect(new Set([...a,...b].map(x=>x.email)).size).toBe(3);
 const found=(await list('search=%20ALPHA%20&status=PENDING')).json();expect(found).toHaveLength(1);expect(found[0].email).toBe('alpha@example.test');expect(found[0].id).not.toBe(foreign.id);
 expect((await list('status=CANCELED')).json()).toEqual([]);
 await care.invitations.cancel(p.actor,found[0].id);expect((await list('status=CANCELED')).json()).toHaveLength(1);
 const patient=await user('PATIENT');expect((await app.inject({method:'GET',url:'/api/v1/invitations',headers:{authorization:`Bearer ${patient.pair.accessToken}`}})).statusCode).toBe(403);
 await expect(care.invitations.cancel(other.actor,found[0].id)).rejects.toThrow();
 expect((await care.invitations.list(other.actor,{limit:20,offset:0}))).toMatchObject([{id:foreign.id,status:'PENDING'}]);
});
it('links accepted recipients only while the relationship is active and permits reinvitation after ending',async()=>{
 const patient=await user('PATIENT'),inv=await invitation('PATIENT',patient.email);
 expect((await post('/invitations/redeem',{token:inv.token},patient.pair.accessToken)).statusCode).toBe(200);
 expect(await care.invitations.list(inv.creator,{limit:20,offset:0})).toMatchObject([{status:'ACCEPTED',patientId:patient.actor.userId}]);
 await expect(care.invitations.create(inv.creator,patient.email)).rejects.toMatchObject({code:'RELATIONSHIP_ALREADY_ACTIVE'});
 // The accepted association survives the patient's later email change.
 await db.admin.query('UPDATE app.users SET email=$1 WHERE id=$2',[`${v7()}@example.test`,patient.actor.userId]);
 expect((await care.invitations.list(inv.creator,{limit:20,offset:0}))[0]!.patientId).toBe(patient.actor.userId);
 await expect(care.invitations.create(inv.creator,patient.email)).rejects.toMatchObject({code:'RELATIONSHIP_ALREADY_ACTIVE'});
 const link=(await db.admin.query('SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2',[inv.creator.userId,patient.actor.userId])).rows[0].id;
 await care.relationships.end(inv.creator,link);
 expect((await care.invitations.list(inv.creator,{limit:20,offset:0}))[0]).toMatchObject({status:'ACCEPTED',patientId:null});
 await care.invitations.create(inv.creator,patient.email);
 expect(await care.invitations.list(inv.creator,{limit:20,offset:0})).toMatchObject([{status:'PENDING',patientId:null}]);
});
it('serializes concurrent sends to one pending attempt and one queued email',async()=>{
 const p=await user('PSYCHOLOGIST'),email=`${v7()}@example.test`;
 const results=await Promise.allSettled([care.invitations.create(p.actor,email),care.invitations.create(p.actor,email.toUpperCase())]);
 expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
 expect(results.find(r=>r.status==='rejected')).toMatchObject({reason:{code:'INVITATION_ALREADY_PENDING',statusCode:409}});
 expect((await db.admin.query('SELECT count(*)::int AS n FROM app.invitations WHERE psychologist_id=$1',[p.actor.userId])).rows[0].n).toBe(1);
 expect((await db.admin.query('SELECT count(*)::int AS n FROM care_private.mail_outbox WHERE user_id=$1',[p.actor.userId])).rows[0].n).toBe(1);
 await assertDatabaseSecurity(db.runtime);
});

it('stores recipient names on the invitation, searches surnames and never creates an account or reveals tokens',async()=>{
 const owner=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST'),email=`${v7()}@example.test`;
 const created=await post('/invitations',{email,firstName:' Ana Clara ',lastName:' D’Ávila Souza '},owner.pair.accessToken);
 expect(created.statusCode,created.body).toBe(201);expect(Object.keys(created.json())).toEqual(['id']);
 expect((await db.admin.query('SELECT count(*)::int AS n FROM app.users WHERE email=$1',[email])).rows[0].n).toBe(0);
 const list=await app.inject({url:'/api/v1/invitations?search='+encodeURIComponent('Ávila'),headers:{authorization:`Bearer ${owner.pair.accessToken}`}});
 expect(list.statusCode,list.body).toBe(200);expect(list.headers['cache-control']).toContain('no-store');
 expect(list.json()).toMatchObject([{id:created.json().id,email,recipientName:'Ana Clara D’Ávila Souza',status:'PENDING'}]);
 expect(list.body).not.toMatch(/token|hash|suggested_patient_name/);
 expect(await care.invitations.list(other.actor,{limit:20,offset:0,search:'ávila'})).toEqual([]);
 await expect(care.invitations.cancel(other.actor,created.json().id)).rejects.toMatchObject({code:'RESOURCE_NOT_FOUND'});
 const duplicate=await post('/invitations',{email,firstName:'Outro',lastName:'Nome'},owner.pair.accessToken);
 expect(duplicate.statusCode,duplicate.body).toBe(409);expect(duplicate.json().code).toBe('INVITATION_ALREADY_PENDING');
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Ana Clara D’Ávila Souza');
});

it('preserves the existing patient-chosen name when accepting a named invitation, and still consumes its token once',async()=>{
 const owner=await user('PSYCHOLOGIST'),patient=await user('PATIENT');
 const created=await post('/invitations',{email:patient.email,firstName:'Identificação',lastName:'Da profissional'},owner.pair.accessToken);
 expect(created.statusCode,created.body).toBe(201);expect(await care.mail.deliverOne()).toBe('DELIVERED');
 const token=messages.findLast(m=>m.to===patient.email)!.token;
 const resolved=await post('/invitations/resolve',{token});
 expect(resolved.body).not.toMatch(/suggestedPatientName|Identificação|Da profissional/);
 expect((await post('/invitations/redeem',{token},patient.pair.accessToken)).statusCode).toBe(200);
 expect((await db.admin.query('SELECT display_name FROM app.users WHERE id=$1',[patient.actor.userId])).rows[0].display_name).toBe('Marina Souza');
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]).toMatchObject({recipientName:'Identificação Da profissional',status:'ACCEPTED',patientId:patient.actor.userId});
 expect((await post('/invitations/redeem',{token},patient.pair.accessToken)).statusCode).not.toBe(200);
});

it('resolves legacy accepted invitations from the patient registration only while the owner retains an active link',async()=>{
 const owner=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST'),patient=await user('PATIENT');
 const created=await care.invitations.create(owner.actor,patient.email);
 const foreign=await care.invitations.create(other.actor,patient.email);
 await withIdentity(db.runtime,patient.actor,c=>c.query('SELECT care_api.update_own_patient_details($1,$2,$3,$4)',['Beatriz','D’Ávila Santos','OTHER','PRIVATE-PRONOUNS']));
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBeNull();
 expect(await care.mail.deliverOne()).toBe('DELIVERED');
 const token=messages.findLast(m=>m.to===patient.email)!.token;
 expect((await post('/invitations/redeem',{token},patient.pair.accessToken)).statusCode).toBe(200);
 const response=await app.inject({url:'/api/v1/invitations?search='+encodeURIComponent('Ávila'),headers:{authorization:`Bearer ${owner.pair.accessToken}`}});
 expect(response.statusCode,response.body).toBe(200);
 expect(response.json()).toMatchObject([{id:created.id,recipientName:'Beatriz D’Ávila Santos',patientId:patient.actor.userId,status:'ACCEPTED'}]);
 expect(response.body).not.toMatch(/PRIVATE-PRONOUNS|pronouns|token|hash/);
 await withIdentity(db.runtime,patient.actor,c=>c.query('SELECT care_api.update_own_patient_details($1,$2,$3,$4)',[null,null,null,null]));
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Marina Souza');
 expect((await care.invitations.list(other.actor,{limit:20,offset:0}))[0]).toMatchObject({id:foreign.id,recipientName:null,patientId:null});
 const link=(await db.admin.query('SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2',[owner.actor.userId,patient.actor.userId])).rows[0].id;
 await care.relationships.end(owner.actor,link);
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]).toMatchObject({recipientName:null,patientId:null,status:'ACCEPTED'});
});

it('prioritizes current registration over the invitation name without overwriting either name',async()=>{
 const owner=await user('PSYCHOLOGIST'),patient=await user('PATIENT');
 const created=await care.invitations.create(owner.actor,patient.email,{firstName:'Identificação',lastName:'Do convite'});
 await withIdentity(db.runtime,patient.actor,c=>c.query('SELECT care_api.update_own_patient_details($1,$2,$3,$4)',['Ana Clara','Oliveira',null,null]));
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Identificação Do convite');
 expect(await care.mail.deliverOne()).toBe('DELIVERED');
 const token=messages.findLast(m=>m.to===patient.email)!.token;
 expect((await post('/invitations/redeem',{token},patient.pair.accessToken)).statusCode).toBe(200);
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Ana Clara Oliveira');
 await withIdentity(db.runtime,patient.actor,c=>c.query('SELECT care_api.update_own_patient_details($1,$2,$3,$4)',['Ana Clara','Oliveira Costa',null,null]));
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Ana Clara Oliveira Costa');
 expect((await db.admin.query('SELECT suggested_patient_name FROM app.invitations WHERE id=$1',[created.id])).rows[0].suggested_patient_name).toBe('Identificação Do convite');
 // Missing optional registration names retain the invitation identification.
 await withIdentity(db.runtime,patient.actor,c=>c.query('SELECT care_api.update_own_patient_details($1,$2,$3,$4)',[null,null,null,null]));
 expect((await care.invitations.list(owner.actor,{limit:20,offset:0}))[0]!.recipientName).toBe('Identificação Do convite');
});

it('returns PATIENT_LIMIT_REACHED for valid named requests when the real trial capacity is full',async()=>{
 const owner=await user('PSYCHOLOGIST');
 const entitlements=await care.entitlements.get(owner.actor);
 expect(entitlements.PATIENT_LIMIT).toBe(4);
 for(let i=0;i<entitlements.PATIENT_LIMIT;i++){
  const patient=await user('PATIENT');
  await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[v7(),owner.actor.userId,patient.actor.userId]);
 }
 const response=await post('/invitations',{email:`${v7()}@example.test`,firstName:'Paula',lastName:'Fernandes'},owner.pair.accessToken);
 expect(response.statusCode,response.body).toBe(403);expect(response.json().code).toBe('PATIENT_LIMIT_REACHED');
 expect((await db.admin.query('SELECT count(*)::int AS n FROM app.invitations WHERE psychologist_id=$1',[owner.actor.userId])).rows[0].n).toBe(0);
 expect((await db.admin.query('SELECT count(*)::int AS n FROM care_private.mail_outbox WHERE user_id=$1',[owner.actor.userId])).rows[0].n).toBe(0);
});
