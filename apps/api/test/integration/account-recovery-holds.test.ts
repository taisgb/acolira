import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase,migrationDirectory,rollbackThroughMigration} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {AdminService} from '../../src/modules/admin/service.js';
import {provisionAdmin} from '../../src/modules/admin/provision.js';
import {totp} from '../../src/modules/admin/totp.js';
import {AccountService} from '../../src/modules/account/service.js';
import {AccountRecoveryService} from '../../src/modules/account-recovery/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {migrate} from '../../src/infrastructure/database/migrate.js';
import {assertDatabaseSecurity,assertDatabaseSecurityInvariants} from '../../src/infrastructure/database/security.js';
import type {EmailDelivery,EmailMessage} from '../../src/infrastructure/email/service.js';
import type {Identity} from '../../src/security/authentication.js';

// Impedimento administrativo persistente de reativacao (0074): a fonte da regra e a tabela, nao o log de auditoria.
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Mail implements EmailDelivery {messages:EmailMessage[]=[];async send(m:EmailMessage){this.messages.push(m);}}
const mail=new Mail(),adminPassword=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,adminService:AdminService,account:AccountService,recovery:AccountRecoveryService,care:ReturnType<typeof createCareServices>,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;password:string;token:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);adminService=await AdminService.create(db.runtime,crypto,authConfig);account=new AccountService(db.runtime,auth,crypto,mail);recovery=await AccountRecoveryService.create(db.runtime,crypto);care=createCareServices(db.runtime,config,crypto,mail);});
beforeEach(async()=>{mail.messages=[];await db.admin.query('TRUNCATE auth_private.account_outbox,care_private.mail_outbox');if((await db.admin.query("SELECT to_regclass('auth_private.account_recovery_buckets') AS t")).rows[0].t)await db.admin.query('TRUNCATE auth_private.account_recovery_buckets');app=await buildApp(config,{auth,admin:adminService,account,accountRecovery:recovery,care,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});
afterAll(async()=>{await db.close();});
let ipCounter=0;const nextIp=()=>`10.${Math.floor(++ipCounter/250)%250}.${ipCounter%250}.${(ipCounter%7)+1}`;
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<User>{const email=v7()+'@example.com',password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Hold fixture'});const pair=await auth.login(email,password),v=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[v.identity.userId]);return {id:v.identity.userId,email,password,token:pair.accessToken};}
const close=(u:User)=>app.inject({method:'POST',url:'/api/v1/me/close-account',headers:{authorization:'Bearer '+u.token},payload:{currentPassword:u.password,confirmDeactivation:true,acknowledgeDataRetention:true}});
const requestHttp=(email:string)=>app.inject({method:'POST',url:'/api/v1/account-recovery/request',remoteAddress:nextIp(),payload:{email}});
const confirmHttp=(payload:object)=>app.inject({method:'POST',url:'/api/v1/account-recovery/confirm',remoteAddress:nextIp(),payload});
async function drain(){for(let n=0;n<30;n++){const o=await account.deliverOne();if(o==='EMPTY')return;if(o==='RETRY')throw Error('retry');}throw Error('unbounded');}
async function linkFor(email:string){const before=mail.messages.length;await db.admin.query('TRUNCATE auth_private.account_recovery_buckets');const r=await requestHttp(email);expect(r.statusCode,r.body).toBe(202);await drain();return mail.messages.slice(before).findLast(m=>m.kind==='account-recovery'&&m.to===email)?.token;}
async function closedUser(){const u=await user();const r=await close(u);expect(r.statusCode,r.body).toBe(200);await drain();return u;}
async function relogin(u:User):Promise<User>{const pair=await auth.login(u.email,u.password);return {...u,token:pair.accessToken};}
const statusOf=async(id:string)=>(await db.admin.query('SELECT status FROM app.users WHERE id=$1',[id])).rows[0].status as string;
const holds=async(id:string)=>(await db.admin.query('SELECT * FROM auth_private.account_reactivation_holds WHERE user_id=$1',[id])).rows;
const activeHolds=async(id:string)=>(await holds(id)).filter(h=>h.released_at===null);
async function signedAdmin(){const email=`admin-${v7()}@example.com`,r0=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password:adminPassword,displayName:'Operacao'}),secret=new URL(r0.otpauthUri).searchParams.get('secret')!;
 const r=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email,password:adminPassword,code:totp(secret,Math.floor(Date.now()/30000))}});expect(r.statusCode,r.body).toBe(200);const v=await auth.authenticate('Bearer '+r.json().accessToken);return {userId:r0.userId,identity:v.identity as Identity};}
const block=(a:{identity:Identity},id:string)=>adminService.setStatus(a.identity,id,'BLOCKED');
const unblock=(a:{identity:Identity},id:string)=>adminService.setStatus(a.identity,id,'ACTIVE');

describe.sequential('impedimento administrativo de reativacao',()=>{
 it('bloqueio do admin sobre conta ja encerrada (BLOCKED->BLOCKED) grava o impedimento; link anterior deixa de valer e nenhum novo e emitido',async()=>{
  const a=await signedAdmin(),u=await closedUser(),token=(await linkFor(u.email))!;expect(token).toBeTruthy();expect(await holds(u.id)).toHaveLength(0);
  await block(a,u.id);
  const h=await activeHolds(u.id);expect(h).toHaveLength(1);expect(h[0]).toMatchObject({origin:'ADMIN_BLOCK',created_by:a.userId,released_at:null});
  expect(await linkFor(u.email)).toBeUndefined();
  const r=await confirmHttp({token,currentPassword:u.password});expect(r.statusCode).toBe(400);expect(r.json().code).toBe('INVALID_ACCOUNT_RECOVERY');
  expect((await confirmHttp({token,newPassword:randomBytes(18).toString('hex')})).statusCode).toBe(400);
  expect(await statusOf(u.id)).toBe('BLOCKED');expect(await activeHolds(u.id)).toHaveLength(1);
 });
 it('bloqueio antes do encerramento: desbloquear libera o impedimento e a recuperacao funciona; bloquear sem desbloquear nao tem encerramento',async()=>{
  const a=await signedAdmin(),u=await user();await block(a,u.id);expect(await activeHolds(u.id)).toHaveLength(1);await unblock(a,u.id);
  const released=(await holds(u.id))[0];expect(released.released_at).not.toBeNull();expect(released.released_by).toBe(a.userId);expect(await activeHolds(u.id)).toHaveLength(0);
  const again=await relogin(u),r=await close(again);expect(r.statusCode,r.body).toBe(200);await drain();
  const token=(await linkFor(u.email))!;expect(token).toBeTruthy();expect((await confirmHttp({token,currentPassword:u.password})).statusCode).toBe(204);expect(await statusOf(u.id)).toBe('ACTIVE');
  const never=await user();await block(a,never.id);expect(await linkFor(never.email)).toBeUndefined();
  expect((await db.admin.query('SELECT 1 FROM auth_private.account_closures WHERE user_id=$1',[never.id])).rowCount).toBe(0);
 });
 it('bloqueio aplicado duas vezes e idempotente: um unico impedimento ativo',async()=>{
  const a=await signedAdmin(),u=await closedUser();await block(a,u.id);const first=(await holds(u.id))[0];await block(a,u.id);
  const rows=await holds(u.id);expect(rows).toHaveLength(1);expect(rows[0].released_at).toBeNull();expect(rows[0].created_at).toEqual(first.created_at);
  expect(Number((await db.admin.query("SELECT count(*) AS n FROM app.audit_logs WHERE resource_id=$1 AND action='ADMIN_ACCOUNT_BLOCKED'",[u.id])).rows[0].n)).toBe(2);
 });
 it('desbloqueio de conta encerrada continua falhando pelo trigger e o impedimento segue ativo',async()=>{
  const a=await signedAdmin(),u=await closedUser();await block(a,u.id);
  await expect(unblock(a,u.id)).rejects.toThrow(/reviewed restoration/);
  expect(await statusOf(u.id)).toBe('BLOCKED');expect(await activeHolds(u.id)).toHaveLength(1);
  expect((await db.admin.query("SELECT 1 FROM app.audit_logs WHERE resource_id=$1 AND action='ADMIN_ACCOUNT_ACTIVE'",[u.id])).rowCount).toBe(0);
 });
 it('a elegibilidade nao depende do log: auditoria errada ou ausente nao muda o resultado; o impedimento e a fonte',async()=>{
  const a=await signedAdmin();
  // Auditoria ADMIN_ACCOUNT_BLOCKED com tipo/identificador errados e nenhum impedimento: segue elegivel.
  const wrong=await closedUser();await db.admin.query("INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES($1,'ADMIN_ACCOUNT_BLOCKED','relationship',$2),($1,'ADMIN_ACCOUNT_BLOCKED','user',$3)",[a.userId,wrong.id,v7()]);
  expect(await linkFor(wrong.email)).toBeTruthy();
  // Encerrado sem nenhuma auditoria de status, mas com impedimento gravado direto: nao elegivel.
  const held=await closedUser();await db.migrator.query("INSERT INTO auth_private.account_reactivation_holds(user_id,origin) VALUES($1,'ADMIN_BLOCK')",[held.id]);
  expect((await db.admin.query("SELECT 1 FROM app.audit_logs WHERE resource_id=$1 AND action LIKE 'ADMIN_ACCOUNT_%'",[held.id])).rowCount).toBe(0);expect(await linkFor(held.email)).toBeUndefined();
  // Impedimento liberado diretamente volta a permitir (a tabela decide).
  await db.migrator.query('UPDATE auth_private.account_reactivation_holds SET released_at=now() WHERE user_id=$1',[held.id]);expect(await linkFor(held.email)).toBeTruthy();
  // Estado inconsistente (encerramento vigente com usuario ATIVO): nao elegivel.
  const odd=await closedUser();const c=await db.admin.connect();try{await c.query('BEGIN');await c.query('SET LOCAL session_replication_role=replica');await c.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[odd.id]);await c.query('COMMIT');}finally{c.release();}
  expect(await linkFor(odd.email)).toBeUndefined();
 });
 it('encerrar -> recuperar -> encerrar -> admin bloqueia -> nao recupera; sem bloqueio recupera',async()=>{
  const a=await signedAdmin();
  const blocked=await closedUser();expect((await confirmHttp({token:(await linkFor(blocked.email))!,currentPassword:blocked.password})).statusCode).toBe(204);
  expect((await close(await relogin(blocked))).statusCode).toBe(200);await drain();await block(a,blocked.id);
  expect(await linkFor(blocked.email)).toBeUndefined();expect(await statusOf(blocked.id)).toBe('BLOCKED');
  const clean=await closedUser();expect((await confirmHttp({token:(await linkFor(clean.email))!,currentPassword:clean.password})).statusCode).toBe(204);
  expect((await close(await relogin(clean))).statusCode).toBe(200);await drain();
  const t=await linkFor(clean.email);expect(t).toBeTruthy();expect((await confirmHttp({token:t,currentPassword:clean.password})).statusCode).toBe(204);expect(await statusOf(clean.id)).toBe('ACTIVE');
 });
 it('as acoes gravadas por set_user_status continuam ADMIN_ACCOUNT_BLOCKED e ADMIN_ACCOUNT_ACTIVE',async()=>{
  const a=await signedAdmin(),u=await user();await block(a,u.id);await unblock(a,u.id);
  expect((await db.admin.query("SELECT action FROM app.audit_logs WHERE resource_id=$1 AND resource_type='user' AND action LIKE 'ADMIN_%' ORDER BY created_at,action",[u.id])).rows.map(r=>r.action).sort()).toEqual(['ADMIN_ACCOUNT_ACTIVE','ADMIN_ACCOUNT_BLOCKED']);
  expect((await db.admin.query("SELECT DISTINCT action FROM app.audit_logs WHERE actor_user_id=$1 AND action NOT IN ('ADMIN_LOGIN','ADMIN_LOGIN_FAILED')",[a.userId])).rows.map(r=>r.action).sort()).toEqual(expect.arrayContaining(['ADMIN_ACCOUNT_ACTIVE','ADMIN_ACCOUNT_BLOCKED']));
  expect(await adminService.setStatus(a.identity,u.id,'BLOCKED')).toBeUndefined();
  await expect(adminService.setStatus(a.identity,v7(),'BLOCKED')).rejects.toMatchObject({statusCode:404});
 });
 it('set_user_status em paralelo com a confirmacao (24 rodadas): bloqueio confirmado nunca termina ATIVO com impedimento ativo, sem deadlock',async()=>{
  const a=await signedAdmin();
  for(let round=0;round<24;round++){
   const u=await closedUser(),token=(await linkFor(u.email))!;
   const [blocked,conf]=await Promise.allSettled([block(a,u.id),confirmHttp({token,currentPassword:u.password})]);
   expect(blocked.status,String((blocked as PromiseRejectedResult).reason)).toBe('fulfilled');
   expect(conf.status).toBe('fulfilled');expect([204,400]).toContain((conf as PromiseFulfilledResult<Awaited<ReturnType<typeof confirmHttp>>>).value.statusCode);
   expect(await statusOf(u.id)).toBe('BLOCKED');expect(await activeHolds(u.id)).toHaveLength(1);
  }
 },300000);
 it('o impedimento e a unica fonte: set_user_status e a funcao atual e o runtime nao toca a tabela',async()=>{
  await expect(db.runtime.query('SELECT * FROM auth_private.account_reactivation_holds')).rejects.toThrow();
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
 });
});

describe.sequential('0074: backfill do impedimento, rollback e reaplicacao',()=>{
 it('rollback da 0074 restaura set_user_status da 0007 e a elegibilidade da 0073; a reaplicacao cria impedimentos conservadores (a), (b), (c) e preserva a conta limpa',async()=>{
  const a=await signedAdmin();
  expect((await db.admin.query("SELECT prosrc LIKE '%account_reactivation_holds%' AS has FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='admin_api' AND proname='set_user_status'")).rows[0].has).toBe(true);
  // A 0075 (posterior) e revertida antes da 0074 e reaplicada junto com ela.
  expect(await rollbackThroughMigration(db.migrator,'0074_account_reactivation_holds.up.sql')).toEqual(['0074_account_reactivation_holds.up.sql','0075_admin_plan_grants.up.sql','0076_care_goal_lookup_by_id.up.sql','0077_registration_identity.up.sql']);await assertDatabaseSecurityInvariants(db.runtime);
  expect((await db.admin.query("SELECT prosrc LIKE '%account_reactivation_holds%' AS has FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='admin_api' AND proname='set_user_status'")).rows[0].has).toBe(false);
  expect((await db.admin.query("SELECT to_regclass('auth_private.account_reactivation_holds') AS t")).rows[0].t).toBeNull();
  // Cenarios legados (0073 aplicada, sem a tabela de impedimentos).
  const clean=await closedUser();
  const viaA=await user();await db.admin.query("INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES($1,'ADMIN_ACCOUNT_BLOCKED','user',$2)",[a.userId,viaA.id]);
  const viaB=await closedUser();await block(a,viaB.id);
  const viaC1=await user();await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[viaC1.id]);
  const viaC2=await user();await db.admin.query("INSERT INTO auth_private.account_closures(user_id,recovery_deadline_at) VALUES($1,now()+interval '30 days')",[viaC2.id]);
  const unblocked=await user();await block(a,unblocked.id);await unblock(a,unblocked.id);
  await migrate(db.migrator,migrationDirectory,'up');
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
  for(const [name,u] of [['a',viaA],['b',viaB],['c1',viaC1],['c2',viaC2]] as const){const h=await holds(u.id);expect(h,name).toHaveLength(1);expect(h[0],name).toMatchObject({origin:'BACKFILL',released_at:null,created_by:null});}
  expect(await holds(clean.id)).toHaveLength(0);expect(await holds(unblocked.id)).toHaveLength(0);
  expect(await linkFor(viaB.email)).toBeUndefined();
  const token=await linkFor(clean.email);expect(token).toBeTruthy();expect((await confirmHttp({token,currentPassword:clean.password})).statusCode).toBe(204);
  // O backfill so escreve em holds: nenhum encerramento existente perdeu dados alem do prazo preenchido.
  expect(Number((await db.admin.query("SELECT count(*) AS n FROM auth_private.account_closures WHERE recovery_deadline_at IS NULL")).rows[0].n)).toBe(0);
 });
});
