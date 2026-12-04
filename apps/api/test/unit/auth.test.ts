import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SignJWT, decodeJwt } from 'jose';
import { v7 } from 'uuid';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { TokenService, hashRefreshToken, newRefreshToken } from '../../src/modules/auth/tokens.js';
import { authorize } from '../../src/security/policies.js';
import { registerSchema } from '../../src/modules/auth/contracts.js';

const config = loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const tokens = new TokenService(config);
const identity = {userId:v7(),role:'PATIENT' as const};
describe('identity contracts and tokens', () => {
  it('requires a signing secret and short TTL configuration', () => {
    expect(() => loadAuthConfig({})).toThrow('JWT_SECRET_BASE64');
    expect(() => loadAuthConfig({JWT_SECRET_BASE64:'unsafe'})).toThrow();
    expect(() => loadAuthConfig({JWT_SECRET_BASE64:config.JWT_SECRET_BASE64,ACCESS_TOKEN_TTL_SECONDS:'3600'})).toThrow();
  });
  it('normalizes email, rejects privileged registration and mass assignment', () => {
    const input = {email:'  Pessoa@EXAMPLE.COM  ',password:'secure-test-password',role:'PATIENT',displayName:'Pessoa'};
    expect(registerSchema.parse(input).email).toBe('pessoa@example.com');
    expect(registerSchema.safeParse({...input,role:'ADMIN'}).success).toBe(false);
    expect(registerSchema.safeParse({...input,emailVerified:true}).success).toBe(false);
  });
  it('registers with first name, last name and pronouns, deriving the display name', () => {
    const base = {email:'pessoa@example.com',password:'secure-test-password',role:'PSYCHOLOGIST'};
    const parsed = registerSchema.parse({...base,firstName:'  Marina ',lastName:'Souza',pronouns:'SHE_HER',crpNumber:'123456',crpUf:'SP',termsAccepted:true});
    expect(parsed.displayName).toBe('Marina Souza');
    expect(parsed.pronounsCustom).toBeUndefined();
    expect(registerSchema.parse({...base,firstName:'Alex',lastName:'Lima',pronouns:'OTHER',pronounsCustom:'ile/dele',crpNumber:'123456',crpUf:'RJ',termsAccepted:true}).pronounsCustom).toBe('ile/dele');
  });
  it('requires the whole identity and a custom pronoun only for OTHER', () => {
    const base = {email:'pessoa@example.com',password:'secure-test-password',role:'PATIENT'};
    expect(registerSchema.safeParse(base).success).toBe(false);
    expect(registerSchema.safeParse({...base,firstName:'Ana'}).success).toBe(false);
    expect(registerSchema.safeParse({...base,firstName:'Ana',lastName:'Reis'}).success).toBe(false);
    expect(registerSchema.safeParse({...base,firstName:'Ana',lastName:'Reis',pronouns:'OTHER'}).success).toBe(false);
    expect(registerSchema.safeParse({...base,firstName:'Ana',lastName:'Reis',pronouns:'SHE_HER',pronounsCustom:'ela'}).success).toBe(false);
    expect(registerSchema.safeParse({...base,firstName:'Ana',lastName:'Reis',pronouns:'MALE'}).success).toBe(false);
    expect(registerSchema.safeParse({...base,displayName:'Ana Reis'}).success).toBe(true);
  });
  it('requires terms acceptance, and CRP with UF only for psychologists', () => {
    const id = {email:'pessoa@example.com',password:'secure-test-password',firstName:'Ana',lastName:'Reis',pronouns:'SHE_HER' as const};
    expect(registerSchema.safeParse({...id,role:'PATIENT'}).success).toBe(false);
    expect(registerSchema.safeParse({...id,role:'PATIENT',termsAccepted:true}).success).toBe(true);
    expect(registerSchema.safeParse({...id,role:'PATIENT',termsAccepted:true,crpNumber:'123456',crpUf:'SP'}).success).toBe(false);
    expect(registerSchema.safeParse({...id,role:'PSYCHOLOGIST',termsAccepted:true}).success).toBe(false);
    expect(registerSchema.safeParse({...id,role:'PSYCHOLOGIST',termsAccepted:true,crpNumber:'12',crpUf:'SP'}).success).toBe(false);
    expect(registerSchema.safeParse({...id,role:'PSYCHOLOGIST',termsAccepted:true,crpNumber:'123456',crpUf:'XX'}).success).toBe(false);
    expect(registerSchema.safeParse({...id,role:'PSYCHOLOGIST',termsAccepted:true,crpNumber:'123456',crpUf:'SP'}).success).toBe(true);
  });
  it('issues minimal JWT claims and verifies signed identity', async () => {
    const sessionId = v7();
    const token = await tokens.issue(identity,sessionId);
    expect(await tokens.verify(token)).toEqual({identity,sessionId});
    expect(Object.keys(decodeJwt(token)).sort()).toEqual(['aud','exp','iat','iss','jti','role','sid','sub']);
  });
  it.each(['expired','issuer','audience','algorithm','type','missing-session','lifetime'] as const)('rejects %s tokens', async reason => {
    const now = Math.floor(Date.now()/1000);
    const payload: Record<string,unknown> = {sub:identity.userId,role:identity.role,sid:v7(),jti:v7(),iat:now,exp:now+600,iss:config.JWT_ISSUER,aud:config.JWT_AUDIENCE};
    if (reason === 'expired') payload.exp=now-1;
    if (reason === 'issuer') payload.iss='other';
    if (reason === 'audience') payload.aud='other';
    if (reason === 'missing-session') delete payload.sid;
    if (reason === 'lifetime') payload.exp=now+3600;
    const token = await new SignJWT(payload).setProtectedHeader({alg:reason === 'algorithm' ? 'HS384':'HS256',typ:reason === 'type' ? 'JWT':'at+jwt'}).sign(Buffer.from(config.JWT_SECRET_BASE64,'base64'));
    await expect(tokens.verify(token)).rejects.toThrow();
  });
  it('rejects a foreign signature', async () => {
    const other = new TokenService(loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));
    await expect(tokens.verify(await other.issue(identity,v7()))).rejects.toThrow();
  });
  it('creates random opaque refresh tokens and stores only a digest', () => {
    const a=newRefreshToken(); const b=newRefreshToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); expect(a).not.toBe(b);
    expect(hashRefreshToken(a)).toMatch(/^[a-f0-9]{64}$/); expect(hashRefreshToken(a)).not.toBe(a);
  });
  it('denies cross-object access and keeps admin disabled until MFA', () => {
    expect(() => authorize('profile.read',identity,v7())).toThrow('RESOURCE_NOT_FOUND');
    expect(() => authorize('session.create',{...identity,role:'ADMIN'})).toThrow('ACCESS_DENIED');
    expect(() => authorize('profile.update',identity)).not.toThrow();
  });
});
