import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect } from 'vitest';
import { createTestDatabase, isolatedTestUrl } from './helpers/database.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { PasswordRecoveryService } from '../../src/modules/password-recovery/service.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import type { EmailMessage } from '../../src/infrastructure/email/service.js';
import { hashRefreshToken } from '../../src/modules/auth/tokens.js';
import { assertDatabaseSecurity } from '../../src/infrastructure/database/security.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { buildApp } from '../../src/app.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:isolatedTestUrl().toString()});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,recovery:PasswordRecoveryService,app:Awaited<ReturnType<typeof buildApp>>,messages:EmailMessage[]=[],fail=false;
beforeAll(async()=>{db=await createTestDatabase();await assertDatabaseSecurity(db.runtime);auth=await AuthService.create(db.runtime,loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));recovery=await PasswordRecoveryService.create(db.runtime,crypto,{send:async m=>{if(fail)throw new Error('SMTP PRIVATE FAILURE');messages.push(m);}});});
beforeEach(async()=>{messages=[];fail=false;await db.admin.query('TRUNCATE auth_private.password_reset_tokens,auth_private.recovery_outbox,auth_private.recovery_requests');app=await buildApp(config,{auth,recovery,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{if(db){await db.admin.query('TRUNCATE auth_private.password_reset_tokens,auth_private.recovery_outbox,auth_private.recovery_requests');await db.close();}});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT') {const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password),identity=(await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;return {email,password,pair,identity,id:identity.userId};}
const request=(email:string)=>app.inject({method:'POST',url:'/api/v1/auth/password-recovery/request',payload:{email}});
const confirm=(token:string,newPassword=randomBytes(24).toString('hex'))=>app.inject({method:'POST',url:'/api/v1/auth/password-recovery/confirm',payload:{token,newPassword}});
async function issue(email:string) {expect((await request(email)).statusCode).toBe(202);expect(await recovery.deliverOne()).toBe('DELIVERED');return messages.at(-1)!.token;}
describe.sequential('password recovery with isolated PostgreSQL',()=>{
 it('returns identical acceptance for eligible, missing, ADMIN and blocked accounts without sending synchronously',async()=>{
  const a=await user(),admin=await user(),blocked=await user();await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[blocked.id]);
  for(const email of [a.email,admin.email,blocked.email,`${v7()}@example.com`]){const r=await request(email);expect(r.statusCode).toBe(202);expect(r.json()).toEqual({status:'accepted'});expect(r.body).not.toContain(email);}
  expect(messages).toHaveLength(0);const encrypted=JSON.stringify((await db.admin.query('SELECT * FROM auth_private.recovery_outbox')).rows);expect(encrypted).not.toContain(a.email);
  for(let i=0;i<4;i++)await recovery.deliverOne();expect(messages.map(m=>m.to)).toEqual([a.email]);expect(await recovery.deliverOne()).toBe('EMPTY');
  await expect(auth.authenticate(`Bearer ${a.pair.accessToken}`)).resolves.toBeDefined();
 });
 it.each(['PATIENT','PSYCHOLOGIST'] as const)('resets %s once, stores only the verifier hash, revokes every session and sends a notice',async role=>{
  const a=await user(role),second=await auth.login(a.email,a.password),token=await issue(a.email);
  const stored=(await db.admin.query('SELECT token_hash FROM auth_private.password_reset_tokens WHERE user_id=$1',[a.id])).rows[0];expect(stored.token_hash).toBe(hashRefreshToken(token));
  expect((await db.admin.query('SELECT payload_encrypted FROM auth_private.recovery_outbox')).rows[0].payload_encrypted).toBeNull();
  const replacement=randomBytes(24).toString('hex');expect((await confirm(token,replacement)).statusCode).toBe(204);expect((await confirm(token)).statusCode).toBe(400);
  for(const pair of [a.pair,second]){await expect(auth.authenticate(`Bearer ${pair.accessToken}`)).rejects.toMatchObject({statusCode:401});await expect(auth.refresh(pair.refreshToken)).rejects.toMatchObject({statusCode:401});}
  await expect(auth.login(a.email,a.password)).rejects.toMatchObject({statusCode:401});await expect(auth.login(a.email,replacement)).resolves.toHaveProperty('accessToken');
  expect(await recovery.deliverOne()).toBe('DELIVERED');expect(messages.at(-1)).toEqual({kind:'password-changed',to:a.email,token:''});
 });
 it('allows only one concurrent confirmation and one successful audit event',async()=>{
  const a=await user(),token=await issue(a.email);const results=await Promise.all([confirm(token),confirm(token)]);expect(results.map(r=>r.statusCode).sort()).toEqual([204,400]);
  expect((await db.admin.query("SELECT count(*)::int AS n FROM app.audit_logs WHERE actor_user_id=$1 AND action='PASSWORD_RECOVERED'",[a.id])).rows[0].n).toBe(1);
 });
 it('rejects expired tokens, weak passwords, malformed tokens and account mass assignment',async()=>{
  const a=await user(),token=await issue(a.email);expect((await confirm(token,'short')).statusCode).toBe(400);expect((await confirm('invalid')).statusCode).toBe(400);
  const injected=await app.inject({method:'POST',url:'/api/v1/auth/password-recovery/confirm',payload:{token,newPassword:randomBytes(24).toString('hex'),userId:v7()}});expect(injected.statusCode).toBe(400);
  await db.admin.query("UPDATE auth_private.password_reset_tokens SET expires_at=now()-interval '1 second'");expect((await confirm(token)).statusCode).toBe(400);await expect(auth.login(a.email,a.password)).resolves.toBeDefined();
 });
 it('normalizes addresses, applies cooldown and invalidates the previous issued token',async()=>{
  const a=await user(),first=await issue(` ${a.email.toUpperCase()} `);await request(a.email);expect(await recovery.deliverOne()).toBe('EMPTY');
  await db.admin.query("UPDATE auth_private.recovery_requests SET last_requested_at=now()-interval '61 seconds'");const next=await issue(a.email);
  expect((await confirm(first)).statusCode).toBe(400);expect((await confirm(next)).statusCode).toBe(204);
 });
 it('invalidates recovery after a password or account status change, including queued undelivered requests',async()=>{
  const a=await user(),token=await issue(a.email);await auth.changePassword(a.identity,a.password,randomBytes(24).toString('hex'));expect((await confirm(token)).statusCode).toBe(400);
  const b=await user();await request(b.email);await auth.changePassword(b.identity,b.password,randomBytes(24).toString('hex'));expect(await recovery.deliverOne()).toBe('SKIPPED');
  const c=await user(),blockedToken=await issue(c.email);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[c.id]);await db.admin.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[c.id]);expect((await confirm(blockedToken)).statusCode).toBe(400);
 });
 it('retries SMTP without exposing failures, keeps the same token, and purges the envelope on success',async()=>{
  const a=await user();fail=true;expect((await request(a.email)).statusCode).toBe(202);expect(await recovery.deliverOne()).toBe('RETRY');expect(messages).toHaveLength(0);
  const hash=(await db.admin.query('SELECT token_hash FROM auth_private.password_reset_tokens')).rows[0].token_hash;
  fail=false;await db.admin.query("UPDATE auth_private.recovery_outbox SET available_at=now()-interval '1 second'");expect(await recovery.deliverOne()).toBe('DELIVERED');expect(hashRefreshToken(messages[0]!.token)).toBe(hash);
  expect((await db.admin.query('SELECT payload_encrypted FROM auth_private.recovery_outbox')).rows[0].payload_encrypted).toBeNull();
 });
 it('coordinates concurrent workers and denies runtime direct access to recovery tables',async()=>{
  const a=await user();await request(a.email);expect((await Promise.all([recovery.deliverOne(),recovery.deliverOne()])).sort()).toEqual(['DELIVERED','EMPTY']);expect(messages).toHaveLength(1);
  for(const table of ['recovery_outbox','recovery_requests','password_reset_tokens'])await expect(db.runtime.query(`SELECT * FROM auth_private.${table}`)).rejects.toMatchObject({code:'42501'});
 });
 it('expires queued messages without delivery and caps exhausted retries',async()=>{
  const a=await user();await request(a.email);await db.admin.query("UPDATE auth_private.recovery_outbox SET created_at=now()-interval '1 hour',expires_at=now()-interval '1 minute'");expect(await recovery.deliverOne()).toBe('EMPTY');expect(messages).toHaveLength(0);
  expect((await db.admin.query('SELECT status,payload_encrypted FROM auth_private.recovery_outbox')).rows[0]).toEqual({status:'EXPIRED',payload_encrypted:null});
  const b=await user();await request(b.email);fail=true;for(let i=0;i<5;i++){await db.admin.query("UPDATE auth_private.recovery_outbox SET available_at=now()-interval '1 second'");expect(await recovery.deliverOne()).toBe('RETRY');}
  expect(await recovery.deliverOne()).toBe('EMPTY');expect((await db.admin.query("SELECT payload_encrypted FROM auth_private.recovery_outbox WHERE status='FAILED'")).rows[0].payload_encrypted).toBeNull();
 });
});

const adminRequest=(email:string)=>app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/request',payload:{email}});
const adminConfirm=(token:string)=>app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/confirm',payload:{token,newPassword:randomBytes(24).toString('hex')}});
async function administrator(){
 const a=await user();await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[a.id]);
 const generation=v7(),secret=await crypto.encrypt('JBSWY3DPEHPK3PXP',{resource:'admin-mfa',patientId:a.id,id:generation});
 await db.admin.query('INSERT INTO auth_private.admin_mfa(user_id,secret_encrypted,generation,last_counter) VALUES($1,$2,$3,123)',[a.id,secret,generation]);
 return a;
}
describe.sequential('administrator recovery scope',()=>{
 it('accepts every address uniformly but delivers only to active administrators',async()=>{
  const a=await administrator(),patient=await user(),professional=await user('PSYCHOLOGIST'),blocked=await administrator();
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[blocked.id]);
  for(const email of [a.email,patient.email,professional.email,blocked.email,`${v7()}@example.com`]){
   const result=await adminRequest(email);expect(result.statusCode).toBe(202);expect(result.json()).toEqual({status:'accepted'});
  }
  expect(messages).toHaveLength(0);
  for(let i=0;i<5;i++)await recovery.deliverOne();
  expect(messages).toHaveLength(1);expect(messages[0]).toMatchObject({to:a.email,adminRecovery:true});
 });
 it('rejects cross-profile tokens in both directions and preserves MFA, roles and audit',async()=>{
  const patient=await user(),patientToken=await issue(patient.email);
  expect((await adminConfirm(patientToken)).statusCode).toBe(400);
  const a=await administrator();
  const mfa=(await db.admin.query('SELECT * FROM auth_private.admin_mfa WHERE user_id=$1',[a.id])).rows;
  await adminRequest(a.email);expect(await recovery.deliverOne()).toBe('DELIVERED');const token=messages.at(-1)!.token;
  expect((await confirm(token)).statusCode).toBe(400);
  const replacement=randomBytes(24).toString('hex');
  const result=await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/confirm',payload:{token,newPassword:replacement}});
  expect(result.statusCode).toBe(204);expect((await adminConfirm(token)).statusCode).toBe(400);
  expect((await db.admin.query('SELECT * FROM auth_private.admin_mfa WHERE user_id=$1',[a.id])).rows).toEqual(mfa);
  expect((await db.admin.query('SELECT role FROM app.users WHERE id=$1',[a.id])).rows[0].role).toBe('ADMIN');
  const adminService=await AdminService.create(db.runtime,crypto,loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));
  await expect(adminService.login(a.email,replacement,'not-a-totp')).rejects.toMatchObject({statusCode:401});
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.sessions WHERE user_id=$1 AND revoked_at IS NULL',[a.id])).rows[0].n).toBe(0);
  await expect(auth.refresh(a.pair.refreshToken)).rejects.toMatchObject({statusCode:401});
  expect((await db.admin.query("SELECT count(*)::int AS n FROM app.audit_logs WHERE actor_user_id=$1 AND action='PASSWORD_RECOVERED'",[a.id])).rows[0].n).toBe(1);
  expect(await recovery.deliverOne()).toBe('DELIVERED');expect(messages.at(-1)).toMatchObject({kind:'password-changed',adminRecovery:true});
  expect((await confirm(patientToken)).statusCode).toBe(204);
 });
 it('rejects expired admin tokens, concurrent reuse and attempts to set scope or another account',async()=>{
  const a=await administrator();await adminRequest(a.email);await recovery.deliverOne();const token=messages.at(-1)!.token;
  const injected=await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/confirm',payload:{token,newPassword:randomBytes(24).toString('hex'),userId:v7()}});expect(injected.statusCode).toBe(400);
  const results=await Promise.all([adminConfirm(token),adminConfirm(token)]);expect(results.map(r=>r.statusCode).sort()).toEqual([204,400]);
  const b=await administrator();await adminRequest(b.email);await recovery.deliverOne();const expired=messages.at(-1)!.token;
  await db.admin.query("UPDATE auth_private.password_reset_tokens SET expires_at=now()-interval '1 second' WHERE user_id=$1",[b.id]);
  expect((await adminConfirm(expired)).statusCode).toBe(400);
 });
 it('shares the existing email cooldown without disclosing account eligibility',async()=>{
  const a=await administrator();await adminRequest(a.email);await adminRequest(a.email);
  expect(await recovery.deliverOne()).toBe('DELIVERED');expect(await recovery.deliverOne()).toBe('EMPTY');
  const invalid=await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/request',payload:{email:a.email,role:'PATIENT'}});expect(invalid.statusCode).toBe(400);
 });
});
