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
import {assertDatabaseSecurity} from '../../src/infrastructure/database/security.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password='Synthetic-password-2026';
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,admin:AdminService,app:Awaited<ReturnType<typeof buildApp>>;
const messages:EmailMessage[]=[];
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async m=>{messages.push(m);}});});
beforeEach(async()=>{messages.length=0;app=await buildApp(config,{auth,care,admin,checkDatabase:()=>assertDatabaseSecurity(db.runtime)});});
afterEach(async()=>{await app.close();});
afterAll(async()=>{if(db){await db.admin.query('TRUNCATE care_private.mail_outbox');await db.admin.query("DELETE FROM app.invitations WHERE invitation_type='BETA'");await db.close();}});
async function user(role:'PATIENT'|'PSYCHOLOGIST',email=`${v7()}@example.test`){await auth.register({email,password,role,displayName:'Marina Souza'});const pair=await auth.login(email,password);const actor=(await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[actor.userId]);return {actor,pair,email};}
async function adminUser(){const a=await provisionAdmin(db.migrator,crypto,{mode:'create',email:`${v7()}@example.test`,password,displayName:'Operação'});const secret=new URL(a.otpauthUri).searchParams.get('secret')!;const email=(await db.admin.query('SELECT email FROM app.users WHERE id=$1',[a.userId])).rows[0].email as string;const pair=await admin.login(email,password,totp(secret,Math.floor(Date.now()/30000)));return (await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;}
async function invitation(type:'PATIENT'|'BETA'='PATIENT',email=`${v7()}@example.test`){const creator=type==='PATIENT'?(await user('PSYCHOLOGIST')).actor:await adminUser();const result=type==='PATIENT'?await care.invitations.create(creator,email):await care.invitations.createBeta(creator,email);expect(await care.mail.deliverOne()).toBe('DELIVERED');const token=messages.findLast(m=>m.to===email)!.token;return {token,email,id:result.id,creator};}
const post=(url:string,payload:Record<string,unknown>,token?:string)=>app.inject({method:'POST',url:'/api/v1'+url,payload,headers:token?{authorization:`Bearer ${token}`}:{}});
it('creates patient, verifies exact destination, accepts and creates session atomically',async()=>{
 const inv=await invitation();const view=await post('/invitations/resolve',{token:inv.token});expect(view.json()).toMatchObject({state:'VALID',type:'PATIENT',email:inv.email,hasAccount:false,senderName:'Marina Souza'});
 const created=await post('/auth/register-invitation',{token:inv.token,displayName:'Paciente',password});expect(created.statusCode,created.body).toBe(200);
 const actor=(await auth.authenticate(`Bearer ${created.json().accessToken}`)).identity;expect(actor.role).toBe('PATIENT');expect((await auth.me(actor)).emailVerified).toBe(true);
 const link=(await db.admin.query('SELECT * FROM app.psychologist_patient_relationships WHERE patient_id=$1',[actor.userId])).rows[0];expect(link.psychologist_id).toBe(inv.creator.userId);expect(link.history_access_from).toEqual(link.started_at);
 expect((await post('/invitations/resolve',{token:inv.token})).json()).toEqual({state:'ACCEPTED'});
 expect((await post('/auth/register-invitation',{token:inv.token,displayName:'Replay',password})).statusCode).toBe(409);
 await assertDatabaseSecurity(db.runtime);
});
it('snapshots an active Professional Space into the patient invitation mail',async()=>{
 const professional=await user('PSYCHOLOGIST');
 const slug=`m${v7().replace(/-/g,'').slice(0,20)}`;
 await db.admin.query("UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000102',status='GUEST',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL,updated_at=now() WHERE psychologist_id=$1",[professional.actor.userId]);
 await db.admin.query("UPDATE app.psychologist_profiles SET space_enabled=true,space_name='Espaço Marina',professional_registration='03/9999',show_crp=true,accent_theme='SAGE' WHERE user_id=$1",[professional.actor.userId]);
 await db.admin.query("INSERT INTO app.professional_slugs(psychologist_id,slug,status) VALUES($1,$2,'ACTIVE') ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,status='ACTIVE',updated_at=now()",[professional.actor.userId,slug]);
 const email=`${v7()}@example.test`;
 await care.invitations.create(professional.actor,email);
 expect(await care.mail.deliverOne()).toBe('DELIVERED');
 expect(messages.findLast(m=>m.to===email)?.professionalSpace).toEqual({slug,spaceName:'Espaço Marina',professionalName:'Marina Souza',registration:'03/9999',accentTheme:'SAGE',logoAvailable:false});
});

it('existing account accepts after login, mismatched email and role are denied',async()=>{
 const patient=await user('PATIENT'),inv=await invitation('PATIENT',patient.email),other=await user('PATIENT'),psych=await user('PSYCHOLOGIST');
 expect((await post('/invitations/redeem',{token:inv.token},other.pair.accessToken)).json().code).toBe('INVITATION_EMAIL_MISMATCH');
 expect((await post('/invitations/redeem',{token:inv.token},psych.pair.accessToken)).statusCode).toBe(403);
 expect((await post('/invitations/redeem',{token:inv.token},patient.pair.accessToken)).statusCode).toBe(200);
 expect((await post('/invitations/redeem',{token:inv.token},patient.pair.accessToken)).statusCode).toBe(403);
});
it('rejects client supplied identity and concurrent replay',async()=>{
 const inv=await invitation();
 for(const extra of [{role:'ADMIN'},{email:'other@example.test'},{plan:'ADVANCED'},{beta:true},{invitationType:'BETA'}])expect((await post('/auth/register-invitation',{token:inv.token,displayName:'Paciente',password,...extra})).statusCode).toBe(400);
 const results=await Promise.all([1,2].map(()=>auth.registerInvitation({token:inv.token,displayName:'Paciente',password}).then(()=>200,()=>409)));expect(results.sort()).toEqual([200,409]);
});
it('rejects expired, canceled and invalid tokens without recipient metadata',async()=>{
 const inv=await invitation();await db.admin.query("UPDATE app.invitations SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1",[inv.id]);
 expect((await post('/invitations/resolve',{token:inv.token})).json()).toEqual({state:'EXPIRED'});
 expect((await post('/auth/register-invitation',{token:inv.token,displayName:'Paciente',password})).statusCode).toBe(409);
 const second=await invitation();await care.invitations.cancel(second.creator,second.id);expect((await post('/invitations/resolve',{token:second.token})).json()).toEqual({state:'CANCELED'});
 expect((await post('/invitations/resolve',{token:randomBytes(32).toString('base64url')})).json()).toEqual({state:'INVALID'});
});
it('rolls back account creation if patient capacity is exhausted',async()=>{
 const inv=await invitation();await db.admin.query('UPDATE app.psychologist_profiles SET patient_limit=1 WHERE user_id=$1',[inv.creator.userId]);
 const first=await user('PATIENT');await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[v7(),inv.creator.userId,first.actor.userId]);
 const response=await post('/auth/register-invitation',{token:inv.token,displayName:'Paciente',password});expect(response.json().code).toBe('PATIENT_LIMIT_REACHED');
 expect((await db.admin.query('SELECT id FROM app.users WHERE email=$1',[inv.email])).rowCount).toBe(0);expect((await post('/invitations/resolve',{token:inv.token})).json().state).toBe('VALID');
});
it('beta onboarding sets server-owned professional role, zero price and four patients',async()=>{
 const inv=await invitation('BETA');const response=await post('/auth/register-invitation',{token:inv.token,displayName:'João Silva',password});expect(response.statusCode,response.body).toBe(200);
 const actor=(await auth.authenticate(`Bearer ${response.json().accessToken}`)).identity;expect(actor.role).toBe('PSYCHOLOGIST');
 expect((await db.admin.query('SELECT status,amount,billing_cycle FROM app.subscriptions WHERE psychologist_id=$1',[actor.userId])).rows[0]).toEqual({status:'BETA',amount:0,billing_cycle:null});expect((await care.entitlements.get(actor)).PATIENT_LIMIT).toBe(4);
});
it('beta existing account, role mismatch, suspension and bulk ending',async()=>{
 const professional=await user('PSYCHOLOGIST'),inv=await invitation('BETA',professional.email);expect((await post('/invitations/redeem',{token:inv.token},professional.pair.accessToken)).statusCode).toBe(200);
 const patient=await user('PATIENT'),wrong=await invitation('BETA',patient.email);expect((await post('/invitations/resolve',{token:wrong.token})).json().state).toBe('ROLE_MISMATCH');
 const pending=await invitation('BETA');await admin.endBeta(pending.creator);expect((await post('/invitations/resolve',{token:pending.token})).json().state).toBe('BETA_ENDED');
 const blocked=await user('PATIENT'),blockInvite=await invitation('PATIENT',blocked.email);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[blocked.actor.userId]);expect((await post('/invitations/resolve',{token:blockInvite.token})).json().state).toBe('ACCOUNT_SUSPENDED');
});
