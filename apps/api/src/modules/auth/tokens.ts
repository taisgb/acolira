import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { v7 } from 'uuid';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import type { AuthConfig } from './config.js';
import { roleSchema } from './contracts.js';

const claimsSchema = z.object({ sub: z.uuid(), sid: z.uuid(), role: roleSchema, jti: z.uuid(), iat: z.number().int(), exp: z.number().int() });
export const hashRefreshToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newRefreshToken = () => randomBytes(32).toString('base64url');
export class TokenService {
  private readonly key: Uint8Array;
  constructor(private readonly config: AuthConfig) { this.key = Buffer.from(config.JWT_SECRET_BASE64,'base64'); }
  issue(identity: Identity, sessionId: string): Promise<string> {
    return new SignJWT({ sid: sessionId, role: identity.role })
      .setProtectedHeader({ alg:'HS256', typ:'at+jwt' }).setSubject(identity.userId)
      .setIssuer(this.config.JWT_ISSUER).setAudience(this.config.JWT_AUDIENCE)
      .setJti(v7()).setIssuedAt().setExpirationTime(`${this.config.ACCESS_TOKEN_TTL_SECONDS}s`).sign(this.key);
  }
  async verify(token: string): Promise<{ identity: Identity; sessionId: string }> {
    const { payload } = await jwtVerify(token,this.key, {
      algorithms:['HS256'], typ:'at+jwt', issuer:this.config.JWT_ISSUER, audience:this.config.JWT_AUDIENCE,
      requiredClaims:['sub','sid','role','jti','iat','exp'], maxTokenAge:this.config.ACCESS_TOKEN_TTL_SECONDS,
    });
    const claims = claimsSchema.parse(payload);
    if (claims.exp <= claims.iat || claims.exp-claims.iat > this.config.ACCESS_TOKEN_TTL_SECONDS) throw new Error('Invalid token lifetime');
    return { identity:{ userId:claims.sub, role:claims.role }, sessionId:claims.sid };
  }
}
