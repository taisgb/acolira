import type pg from 'pg';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { Identity } from '../../security/authentication.js';
import type { Envelope } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { transactionOrm } from '../../infrastructure/database/orm.js';
import { users, sessions } from '../users/schema.js';
import { TERMS_VERSION, type Registration } from './contracts.js';

export type Credential = { user_id: string; role: Identity['role']; status: string; password_hash: string; locked: boolean };
export type SessionResult = { user_id: string; role: Identity['role']; session_id: string; expires_at: Date; outcome?: string };

/** Cadastro com identidade (nome, sobrenome, pronomes) ou o caminho antigo, só com displayName. */
function registerCall(id: string, input: Registration, hash: string): [string, unknown[]] {
  if (input.firstName === undefined || input.lastName === undefined || input.pronouns === undefined) {
    return ['SELECT auth_api.register_user($1,$2,$3,$4,$5)', [id, input.email, input.role, input.displayName, hash]];
  }
  return [
    'SELECT auth_api.register_user_with_profile($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
    [id, input.email, input.role, input.displayName, hash, input.firstName, input.lastName, input.pronouns, input.pronounsCustom ?? null,
      input.crpNumber ?? null, input.crpUf ?? null, TERMS_VERSION],
  ];
}

export class AuthRepository {
  constructor(private readonly pool: pg.Pool) {}
  async register(id: string, input: Registration, hash: string): Promise<void> {
    const [sql, params] = registerCall(id, input, hash);
    await this.pool.query(sql, params);
  }
  // Atomic registration and verification outbox: duplicate e-mails remain a silent 202.
  async registerWithVerification(id:string,input:Registration,hash:string,tokenHash:string,job:string,payload:Envelope):Promise<void> {
    await withIdentity(this.pool,{userId:id,role:input.role},async client=>{
      const [sql, params] = registerCall(id, input, hash);
      await client.query(sql, params);
      const created=(await client.query<{created:boolean}>(
        'SELECT EXISTS(SELECT 1 FROM app.users WHERE id=$1) AS created',[id])).rows[0]?.created;
      const issued=(await client.query<{issued:boolean}>(
        'SELECT care_api.issue_verification_mail($1,$2,$3,$4) AS issued',
        [tokenHash,job,payload,input.email])).rows[0]?.issued;
      if(created && !issued)throw new Error('Registration verification outbox unavailable');
    });
  }
  async inspectInvitation(hash:string):Promise<{state:string;type?:'PATIENT'|'BETA';email?:string}> {
    const result=await this.pool.query<{result:{state:string;type?:'PATIENT'|'BETA';email?:string}}>(
      'SELECT care_api.inspect_invitation($1) AS result',[hash]);
    return result.rows[0]!.result;
  }
  async registerInvitationWithWelcome(
    identity:Identity,params:readonly [string,string,string,string,string,string,string,Date],
    welcome:{job:string;hash:string;payload:Envelope;email:string}
  ) {
    return withIdentity(this.pool,identity,async client=>{
      const row=(await client.query<{result:{code?:string;user_id:string;role:Identity['role'];session_id:string;expires_at:string}}>(
        'SELECT auth_api.register_invitation($1,$2,$3,$4,$5,$6,$7,$8) AS result',[...params])).rows[0]!.result;
      if(row.code)return row;
      const queued=(await client.query<{queued:boolean}>(
        'SELECT care_api.queue_welcome_mail($1,$2,$3,$4) AS queued',
        [welcome.job,welcome.hash,welcome.payload,welcome.email])).rows[0]?.queued;
      if(!queued)throw new Error('Welcome outbox unavailable for invitation registration');
      return row;
    });
  }
  async credentials(email: string): Promise<Credential | undefined> {
    return (await this.pool.query<Credential>('SELECT * FROM auth_api.lookup_credentials($1)',[email])).rows[0];
  }
  async loginFailure(email: string): Promise<void> { await this.pool.query('SELECT auth_api.login_failure($1)',[email]); }
  async createSession(userId: string, expectedHash: string, sessionId: string, refreshHash: string, expiresAt: Date): Promise<SessionResult | undefined> {
    return (await this.pool.query<SessionResult>('SELECT * FROM auth_api.create_session($1,$2,$3,$4,$5)',[userId,expectedHash,sessionId,refreshHash,expiresAt])).rows[0];
  }
  async rotate(oldHash: string, newHash: string): Promise<SessionResult | undefined> {
    return (await this.pool.query<SessionResult>('SELECT * FROM auth_api.rotate_refresh($1,$2)',[oldHash,newHash])).rows[0];
  }
  async validSession(identity: Identity, sessionId: string): Promise<boolean> {
    return withIdentity(this.pool,identity,async client => {
      const rows = await transactionOrm(client).select({ id:sessions.id }).from(sessions)
        .innerJoin(users,eq(users.id,sessions.userId))
        .where(and(eq(sessions.id,sessionId),eq(sessions.userId,identity.userId),isNull(sessions.revokedAt),gt(sessions.expiresAt,new Date()),eq(users.status,'ACTIVE'),eq(users.role,identity.role))).limit(1);
      return rows.length === 1;
    });
  }
  async me(identity: Identity) {
    return withIdentity(this.pool,identity,async client => (await transactionOrm(client).select().from(users).where(eq(users.id,identity.userId)).limit(1))[0]);
  }
  async updateProfile(identity: Identity, displayName: string) {
    return withIdentity(this.pool,identity,async client => {
      const result = await transactionOrm(client).update(users).set({displayName,updatedAt:new Date()}).where(eq(users.id,identity.userId)).returning();
      return result[0];
    });
  }
  async listSessions(identity: Identity) {
    return withIdentity(this.pool,identity,client => transactionOrm(client).select({id:sessions.id,createdAt:sessions.createdAt,expiresAt:sessions.expiresAt})
      .from(sessions).where(and(eq(sessions.userId,identity.userId),isNull(sessions.revokedAt),gt(sessions.expiresAt,new Date())))
      .orderBy(desc(sessions.createdAt),desc(sessions.id)).limit(100));
  }
  async revoke(identity: Identity, sessionId: string | null): Promise<number> {
    return withIdentity(this.pool,identity,async client => (await client.query<{ count:number }>('SELECT auth_api.revoke_sessions($1) AS count',[sessionId])).rows[0]!.count);
  }
  async changePassword(identity: Identity, expected: string, replacement: string): Promise<boolean> {
    return withIdentity(this.pool,identity,async client => (await client.query<{ changed:boolean }>('SELECT auth_api.change_password($1,$2) AS changed',[expected,replacement])).rows[0]!.changed);
  }
}
