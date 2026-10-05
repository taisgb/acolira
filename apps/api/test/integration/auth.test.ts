import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { v7 } from 'uuid';
import { decodeJwt } from 'jose';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { hashRefreshToken, TokenService } from '../../src/modules/auth/tokens.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { createTestDatabase } from './helpers/database.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let auth: AuthService;
let app: Awaited<ReturnType<typeof buildApp>>;
const config = loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const authConfig = loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const testTokens = new TokenService(authConfig);
type Pair = {accessToken:string;refreshToken:string;refreshExpiresAt:string};
const bearer = (pair: Pair) => ({authorization:`Bearer ${pair.accessToken}`});

beforeAll(async () => { db=await createTestDatabase(); auth=await AuthService.create(db.runtime,authConfig); });
beforeEach(async () => { app=await buildApp(config,{auth,checkDatabase:async () => { await db.runtime.query('SELECT 1'); }}); });
afterEach(async () => { await app?.close(); });
afterAll(async () => { await db?.close(); });

async function account(role: 'PATIENT'|'PSYCHOLOGIST' = 'PATIENT') {
  const input = {email:`${v7()}@example.com`,password:randomBytes(24).toString('base64url'),role,displayName:'Pessoa de teste'};
  await auth.register(input);
  const id = (await db.admin.query('SELECT id FROM app.users WHERE email=$1',[input.email])).rows[0].id as string;
  return {...input,id,identity:{userId:id,role}};
}
async function login(user: {email:string;password:string}): Promise<Pair> {
  const response=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:user.email,password:user.password}});
  expect(response.statusCode,response.body).toBe(200); return response.json<Pair>();
}
const me = (pair: Pair) => app.inject({url:'/api/v1/me',headers:bearer(pair)});
const refresh = (pair: Pair) => app.inject({method:'POST',url:'/api/v1/auth/refresh',payload:{refreshToken:pair.refreshToken}});

describe.sequential('identity API and PostgreSQL security boundary', () => {
  it('registers normalized email without enumerating duplicates or replacing the password', async () => {
    const email=`${v7()}@example.com`; const password=randomBytes(24).toString('base64url');
    const input={email:` ${email.toUpperCase()} `,password,role:'PATIENT',displayName:'Pessoa'};
    const created=await app.inject({method:'POST',url:'/api/v1/auth/register',payload:input});
    const duplicate=await app.inject({method:'POST',url:'/api/v1/auth/register',payload:{...input,password:randomBytes(24).toString('hex')}});
    expect(created.statusCode).toBe(202); expect(duplicate.statusCode).toBe(202); expect(created.json()).toEqual(duplicate.json());
    const rows=await db.admin.query('SELECT id FROM app.users WHERE email=$1',[email]); expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].id[14]).toBe('7');
    const pair=await login({email,password});
    expect(decodeJwt(pair.accessToken).sid?.toString()[14]).toBe('7');
    const profile=(await me(pair)).json();
    expect(profile.email).toBe(email); expect(profile.emailVerified).toBe(false);
    expect(profile).not.toHaveProperty('password'); expect(profile).not.toHaveProperty('password_hash');
    const stored=(await db.admin.query('SELECT password_hash FROM auth_private.credentials WHERE user_id=$1',[profile.id])).rows[0].password_hash;
    expect(stored).toMatch(/^\$argon2id\$v=19\$/);
    expect(stored.split('$')[3].split(',').sort()).toEqual(['m=65536','p=1','t=3']); expect(stored).not.toContain(password);
  });
  it.each(['PATIENT','PSYCHOLOGIST'] as const)('allows %s login and access to their own profile', async role => {
    const user=await account(role); const pair=await login(user);
    const response=await me(pair); expect(response.statusCode).toBe(200); expect(response.json().id).toBe(user.id); expect(response.json().role).toBe(role);
  });
  it('rejects admin registration, role/status injection and weak passwords', async () => {
    const input={email:`${v7()}@example.com`,password:randomBytes(24).toString('hex'),role:'PATIENT',displayName:'Pessoa'};
    for (const payload of [{...input,role:'ADMIN'},{...input,status:'ACTIVE'},{...input,password:'short'}]) {
      expect((await app.inject({method:'POST',url:'/api/v1/auth/register',payload})).statusCode).toBe(400);
    }
  });
  it('returns the same login error for unknown email and wrong password', async () => {
    const user=await account();
    for (const email of [user.email,`${v7()}@example.com`]) {
      const response=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email,password:'incorrect-password'}});
      expect(response.statusCode).toBe(401); expect(response.json().code).toBe('INVALID_CREDENTIALS'); expect(response.body).not.toContain(email);
    }
  });
  it('locks a known account after five failures, including across client IPs', async () => {
    const user=await account();
    for (let i=0;i<5;i++) {
      expect((await app.inject({method:'POST',url:'/api/v1/auth/login',remoteAddress:`192.0.2.${i+1}`,payload:{email:user.email,password:'wrong-password'}})).statusCode).toBe(401);
    }
    const locked=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:user.email,password:user.password}});
    expect(locked.statusCode).toBe(401);
    await db.admin.query("UPDATE auth_private.credentials SET locked_until=now()-interval '1 minute' WHERE user_id=$1",[user.id]);
    expect((await me(await login(user))).statusCode).toBe(200);
    expect((await db.admin.query('SELECT failed_attempts FROM auth_private.credentials WHERE user_id=$1',[user.id])).rows[0].failed_attempts).toBe(0);
  });
  it('uses verified identity instead of forged client fields and only updates allowed profile fields', async () => {
    const a=await account(); const b=await account(); const pair=await login(a);
    const forged=await app.inject({url:'/api/v1/me',headers:{...bearer(pair),'x-user-id':b.id,'x-role':'ADMIN'}});
    expect(forged.json().id).toBe(a.id);
    for (const payload of [{displayName:'Pessoa',id:b.id},{displayName:'Pessoa',role:'ADMIN'},{displayName:'Pessoa',email:b.email}]) {
      expect((await app.inject({method:'PATCH',url:'/api/v1/me',headers:bearer(pair),payload})).statusCode).toBe(400);
    }
    const updated=await app.inject({method:'PATCH',url:'/api/v1/me',headers:bearer(pair),payload:{displayName:'Nome corrigido'}});
    expect(updated.statusCode).toBe(200); expect(updated.json().displayName).toBe('Nome corrigido');
    expect((await db.admin.query('SELECT display_name FROM app.users WHERE id=$1',[b.id])).rows[0].display_name).toBe(b.displayName);
  });
  it('blocks profile IDOR directly in RLS and denies privilege escalation at the database', async () => {
    const a=await account(); const b=await account();
    await withIdentity(db.runtime,a.identity,async client => {
      expect((await client.query('SELECT id FROM app.users WHERE id=$1',[b.id])).rowCount).toBe(0);
      expect((await client.query('UPDATE app.users SET display_name=$1 WHERE id=$2',['forged',b.id])).rowCount).toBe(0);
    });
    for (const statement of ["UPDATE app.users SET role='ADMIN' WHERE id=$1","DELETE FROM app.users WHERE id=$1",'SELECT * FROM auth_private.credentials WHERE user_id=$1','SELECT * FROM app.audit_logs WHERE actor_user_id=$1']) {
      await expect(withIdentity(db.runtime,a.identity,c => c.query(statement,[a.id]))).rejects.toMatchObject({code:'42501'});
    }
    expect((await db.runtime.query('SELECT * FROM app.users')).rowCount).toBe(0);
  });
  it('rejects a signed token with another user session, a stale role or no live session', async () => {
    const a=await account(); const b=await account(); const bp=await login(b);
    for (const [identity,sid] of [[a.identity,decodeJwt(bp.accessToken).sid as string],[{...b.identity,role:'PSYCHOLOGIST' as const},decodeJwt(bp.accessToken).sid as string],[a.identity,v7()]] as const) {
      const accessToken=await testTokens.issue(identity,sid);
      expect((await me({...bp,accessToken})).statusCode).toBe(401);
    }
  });
  it('rotates the opaque refresh token atomically, preserving the absolute expiration', async () => {
    const user=await account(); const pair=await login(user); const response=await refresh(pair);
    expect(response.statusCode,response.body).toBe(200); const next=response.json<Pair>();
    expect(next.refreshToken).not.toBe(pair.refreshToken); expect(next.refreshExpiresAt).toBe(pair.refreshExpiresAt);
    expect((await me(next)).statusCode).toBe(200);
    const stored=(await db.admin.query('SELECT token_hash,used_at FROM auth_private.refresh_tokens WHERE session_id=$1',[decodeJwt(pair.accessToken).sid])).rows;
    expect(stored).toHaveLength(2); expect(stored.find(r=>r.token_hash===hashRefreshToken(pair.refreshToken))?.used_at).toBeInstanceOf(Date);
    expect(JSON.stringify(stored)).not.toContain(pair.refreshToken); expect(JSON.stringify(stored)).not.toContain(next.refreshToken);
  });
  it('commits refresh reuse revocation without revoking other independent sessions', async () => {
    const user=await account(); const first=await login(user); const other=await login(user);
    const next=(await refresh(first)).json<Pair>();
    expect((await refresh(first)).statusCode).toBe(401);
    expect((await me(next)).statusCode).toBe(401); expect((await refresh(next)).statusCode).toBe(401);
    expect((await me(other)).statusCode).toBe(200);
    const events=await db.admin.query("SELECT id FROM app.audit_logs WHERE actor_user_id=$1 AND action='REFRESH_REUSE_DETECTED'",[user.id]); expect(events.rowCount).toBe(1);
  });
  it('handles concurrent reuse with one rotation and a revoked family', async () => {
    const user=await account(); const pair=await login(user);
    const responses=await Promise.all([refresh(pair),refresh(pair)]);
    expect(responses.map(r=>r.statusCode).sort()).toEqual([200,401]);
    const success=responses.find(r=>r.statusCode===200)!.json<Pair>();
    expect((await me(success)).statusCode).toBe(401);
  });
  it('revokes access and refresh tokens on logout and logout-all', async () => {
    const user=await account(); const first=await login(user); const second=await login(user);
    expect((await app.inject({method:'POST',url:'/api/v1/auth/logout',headers:bearer(first)})).statusCode).toBe(204);
    expect((await me(first)).statusCode).toBe(401); expect((await refresh(first)).statusCode).toBe(401); expect((await me(second)).statusCode).toBe(200);
    const third=await login(user);
    expect((await app.inject({method:'POST',url:'/api/v1/auth/logout-all',headers:bearer(second)})).statusCode).toBe(204);
    expect((await me(second)).statusCode).toBe(401); expect((await me(third)).statusCode).toBe(401); expect((await refresh(third)).statusCode).toBe(401);
  });
  it('prevents enumeration and revocation of another user sessions', async () => {
    const a=await account(); const b=await account(); const ap=await login(a); const bp=await login(b);
    const list=await app.inject({url:'/api/v1/auth/sessions',headers:bearer(ap)});
    expect(list.statusCode).toBe(200); expect(list.json()).toHaveLength(1); expect(list.json()[0].current).toBe(true);
    for (const id of [decodeJwt(bp.accessToken).sid,v7()]) {
      const denied=await app.inject({method:'DELETE',url:`/api/v1/auth/sessions/${id}`,headers:bearer(ap)});
      expect(denied.statusCode).toBe(404); expect(denied.json().code).toBe('RESOURCE_NOT_FOUND');
    }
    expect((await me(bp)).statusCode).toBe(200);
    const own=await app.inject({method:'DELETE',url:`/api/v1/auth/sessions/${decodeJwt(ap.accessToken).sid}`,headers:bearer(ap)});
    expect(own.statusCode).toBe(204); expect((await me(ap)).statusCode).toBe(401);
  });
  it('denies expired sessions even when the access token has not expired', async () => {
    const user=await account(); const pair=await login(user);
    await db.admin.query("UPDATE app.sessions SET created_at=now()-interval '2 days',expires_at=now()-interval '1 minute' WHERE id=$1",[decodeJwt(pair.accessToken).sid]);
    expect((await me(pair)).statusCode).toBe(401); expect((await refresh(pair)).statusCode).toBe(401);
  });
  it('blocks disabled accounts and permanently invalidates their previous sessions', async () => {
    const user=await account(); const pair=await login(user);
    await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[user.id]);
    expect((await me(pair)).statusCode).toBe(401); expect((await refresh(pair)).statusCode).toBe(401);
    expect((await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:user.email,password:user.password}})).statusCode).toBe(401);
    await db.admin.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[user.id]);
    expect((await me(pair)).statusCode).toBe(401); expect((await me(await login(user))).statusCode).toBe(200);
  });
  it('denies admin sessions until MFA exists and revokes sessions after role changes', async () => {
    const user=await account(); const pair=await login(user);
    await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[user.id]);
    expect((await me(pair)).statusCode).toBe(401); expect((await refresh(pair)).statusCode).toBe(401);
    const result=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:user.email,password:user.password}});
    expect(result.statusCode).toBe(401); expect(result.json().code).toBe('INVALID_CREDENTIALS');
  });
  it('requires the current password and revokes all sessions when changing it', async () => {
    const user=await account(); const first=await login(user); const second=await login(user); const replacement=randomBytes(24).toString('hex');
    const wrong=await app.inject({method:'POST',url:'/api/v1/auth/password',headers:bearer(first),payload:{currentPassword:'wrong-password',newPassword:replacement}});
    expect(wrong.statusCode).toBe(401); expect((await me(first)).statusCode).toBe(200);
    const changed=await app.inject({method:'POST',url:'/api/v1/auth/password',headers:bearer(first),payload:{currentPassword:user.password,newPassword:replacement}});
    expect(changed.statusCode,changed.body).toBe(204); expect((await me(first)).statusCode).toBe(401); expect((await refresh(second)).statusCode).toBe(401);
    expect((await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{email:user.email,password:user.password}})).statusCode).toBe(401);
    expect((await me(await login({...user,password:replacement}))).statusCode).toBe(200);
    const events=(await db.admin.query('SELECT action,metadata_safe FROM app.audit_logs WHERE actor_user_id=$1',[user.id])).rows;
    expect(events.some(e=>e.action==='PASSWORD_CHANGED')).toBe(true); expect(events.every(e=>JSON.stringify(e.metadata_safe)==='{}')).toBe(true);
    expect(JSON.stringify(events)).not.toContain(user.password); expect(JSON.stringify(events)).not.toContain(first.refreshToken);
  });
  it('rejects fabricated refresh tokens and direct access to hash storage', async () => {
    expect((await refresh({accessToken:'',refreshToken:randomBytes(32).toString('base64url'),refreshExpiresAt:''})).statusCode).toBe(401);
    await expect(db.runtime.query('SELECT * FROM auth_private.refresh_tokens')).rejects.toMatchObject({code:'42501'});
    const tables=await db.admin.query("SELECT c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('app','auth_private') AND c.relkind='r'");
    expect(tables.rows.every(r=>r.relrowsecurity && r.relforcerowsecurity)).toBe(true);
  });
});
