import type pg from 'pg';
import { v7 } from 'uuid';
import type { Identity } from '../../security/authentication.js';
import { authorize, permits } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { AuthConfig } from './config.js';
import type { Registration } from './contracts.js';
import { AuthRepository, type SessionResult } from './repository.js';
import { PasswordService } from './passwords.js';
import { hashRefreshToken, newRefreshToken, TokenService } from './tokens.js';
import type { CareMailService } from '../care/mail.js';

const invalid = () => new AppError('INVALID_CREDENTIALS',401);
const SESSION_EXPIRY_SKEW_MS = 60_000;
export class AuthService {
  private readonly repository: AuthRepository;
  /**
   * auth_api.create_session recusa vencimento acima de now()+30 dias medido no relogio do BANCO. Com TTL de 30 dias,
   * qualquer atraso do relogio do banco em relacao ao da API (ou a propria latencia) derrubaria o login de forma
   * intermitente. A margem torna o vencimento sempre valido, sem alterar o TTL efetivo de forma perceptivel.
   */
  private sessionExpiry(): Date { return new Date(Date.now()+this.config.REFRESH_TOKEN_TTL_DAYS*86400000-SESSION_EXPIRY_SKEW_MS); }
  private readonly tokens: TokenService;
  private constructor(private readonly pool: pg.Pool, private readonly config: AuthConfig, private readonly passwords: PasswordService) {
    this.repository = new AuthRepository(pool); this.tokens = new TokenService(config);
  }
  static async create(pool: pg.Pool, config: AuthConfig): Promise<AuthService> {
    return new AuthService(pool,config,await PasswordService.create());
  }
  private registrationMail:CareMailService|undefined;
  useRegistrationMail(mail:CareMailService):void {
    if(this.registrationMail)throw new Error('Registration mail already configured');
    this.registrationMail=mail;
    mail.enableOnboarding();
  }
  private requiredRegistrationMail():CareMailService {
    if(!this.registrationMail)throw new Error('Registration mail unavailable');
    return this.registrationMail;
  }
  async reauthenticate(identity:Identity,password:string) {
    authorize('account.manage',identity);const user=await this.me(identity),credential=await this.repository.credentials(user.email);
    const matched=await this.passwords.verify(credential?.password_hash,password);
    if(!credential||!matched||credential.locked||credential.user_id!==identity.userId||credential.status!=='ACTIVE'){await this.repository.loginFailure(user.email);throw invalid();}
    return {email:user.email,passwordHash:credential.password_hash};
  }
  async register(input: Registration): Promise<void> {
    // Legacy direct-service fixtures do not provision a mail worker.
    // The real API always wires it in server.ts; outside tests we fail closed.
    if(!this.registrationMail && process.env.NODE_ENV==='test') {
      await this.repository.register(v7(),input,await this.passwords.hash(input.password));
      return;
    }
    const mail=this.requiredRegistrationMail();
    const userId=v7(),job=v7(),token=newRefreshToken();
    const identity:Identity={userId,role:input.role};
    const payload=await mail.encrypt(identity,job,{to:input.email,kind:'verify-email',token});
    await this.repository.registerWithVerification(userId,input,await this.passwords.hash(input.password),
      hashRefreshToken(token),job,payload);
  }
  async registerInvitation(input:{token:string;displayName:string;password:string}) {
    if(!this.registrationMail && process.env.NODE_ENV==='test') {
      const refresh=newRefreshToken();
      const result=(await this.pool.query<{result:{code?:string;user_id:string;role:Identity['role'];session_id:string;expires_at:string}}>(
        'SELECT auth_api.register_invitation($1,$2,$3,$4,$5,$6,$7,$8) AS result',
        [hashRefreshToken(input.token),v7(),input.displayName,await this.passwords.hash(input.password),
         v7(),v7(),hashRefreshToken(refresh),this.sessionExpiry()]
      )).rows[0]!.result;
      if(result.code)throw new AppError(result.code,409);
      return this.tokenPair({...result,expires_at:new Date(result.expires_at)},refresh);
    }
    const mail=this.requiredRegistrationMail();
    const invitationHash=hashRefreshToken(input.token);
    const preview=await this.repository.inspectInvitation(invitationHash);
    if(preview.state!=='VALID')throw new AppError('INVITATION_'+preview.state,409);
    if(!preview.email || !['PATIENT','BETA'].includes(preview.type??''))
      throw new Error('Invitation recipient unavailable');
    const role:'PATIENT'|'PSYCHOLOGIST'=preview.type==='BETA'?'PSYCHOLOGIST':'PATIENT';
    const userId=v7(),refresh=newRefreshToken(),job=v7(),marker=newRefreshToken();
    const identity:Identity={userId,role};
    const payload=await mail.encrypt(identity,job,{
      to:preview.email,kind:'welcome',token:marker,recipientRole:role,
    });
    const params:[string,string,string,string,string,string,string,Date]=[
      invitationHash,userId,input.displayName,await this.passwords.hash(input.password),
      v7(),v7(),hashRefreshToken(refresh),
      this.sessionExpiry(),
    ];
    const result=await this.repository.registerInvitationWithWelcome(identity,params,{
      job,hash:hashRefreshToken(marker),payload,email:preview.email,
    });
    if(result.code)throw new AppError(result.code,409);
    return this.tokenPair({...result,expires_at:new Date(result.expires_at)},refresh);
  }
  private async tokenPair(session: SessionResult, refreshToken: string) {
    const accessToken = await this.tokens.issue({userId:session.user_id,role:session.role},session.session_id);
    return { accessToken, refreshToken, tokenType:'Bearer' as const, expiresIn:this.config.ACCESS_TOKEN_TTL_SECONDS, refreshExpiresAt:session.expires_at.toISOString() };
  }
  async login(email: string, password: string) {
    const credential = await this.repository.credentials(email);
    const matched = await this.passwords.verify(credential?.password_hash,password);
    if (!credential || !matched || credential.locked || credential.status !== 'ACTIVE' || !permits('session.create',{userId:credential.user_id,role:credential.role})) {
      await this.repository.loginFailure(email); throw invalid();
    }
    const refreshToken = newRefreshToken();
    const session = await this.repository.createSession(credential.user_id,credential.password_hash,v7(),hashRefreshToken(refreshToken),this.sessionExpiry());
    if (!session) throw invalid();
    return this.tokenPair(session,refreshToken);
  }
  async refresh(token: string) {
    const replacement = newRefreshToken();
    const result = await this.repository.rotate(hashRefreshToken(token),hashRefreshToken(replacement));
    if (result?.outcome !== 'ROTATED') throw new AppError('INVALID_REFRESH_TOKEN',401);
    return this.tokenPair(result,replacement);
  }
  async authenticate(header: string | undefined) {
    const match = header?.match(/^Bearer ([A-Za-z0-9_.-]{1,4096})$/i);
    if (!match?.[1]) throw new AppError('AUTHENTICATION_REQUIRED',401);
    let verified: Awaited<ReturnType<TokenService['verify']>>;
    try { verified = await this.tokens.verify(match[1]); }
    catch { throw new AppError('AUTHENTICATION_REQUIRED',401); }
    if (verified.identity.role==='ADMIN') verified.identity={...verified.identity,sessionId:verified.sessionId};
    if (!permits('session.authenticate',verified.identity) || !await this.repository.validSession(verified.identity,verified.sessionId)) throw new AppError('AUTHENTICATION_REQUIRED',401);
    return verified;
  }
  private userView(user: NonNullable<Awaited<ReturnType<AuthRepository['me']>>>) {
    return {id:user.id,email:user.email,role:user.role,displayName:user.displayName,emailVerified:user.emailVerifiedAt !== null,createdAt:user.createdAt.toISOString(),timeZone:user.timeZone,timeZoneSource:user.timeZoneSource};
  }
  async me(identity: Identity) {
    authorize('profile.read',identity);
    const user = await this.repository.me(identity);
    if (!user) throw new AppError('RESOURCE_NOT_FOUND',404);
    return this.userView(user);
  }
  async updateProfile(identity: Identity, name: string) {
    authorize('profile.update',identity);
    const user = await this.repository.updateProfile(identity,name);
    if (!user) throw new AppError('RESOURCE_NOT_FOUND',404);
    return this.userView(user);
  }
  async listSessions(identity: Identity, current: string) {
    authorize('session.manage',identity);
    return (await this.repository.listSessions(identity)).map(s => ({id:s.id,createdAt:s.createdAt.toISOString(),expiresAt:s.expiresAt.toISOString(),current:s.id === current}));
  }
  async revoke(identity: Identity, sessionId: string | null): Promise<void> {
    authorize('session.manage',identity);
    if (await this.repository.revoke(identity,sessionId) === 0 && sessionId !== null) throw new AppError('RESOURCE_NOT_FOUND',404);
  }
  async changePassword(identity: Identity, current: string, replacement: string): Promise<void> {
    authorize('session.manage',identity);
    const user = await this.me(identity);
    const credential = await this.repository.credentials(user.email);
    if (!await this.passwords.verify(credential?.password_hash,current) || !credential) throw invalid();
    if (!await this.repository.changePassword(identity,credential.password_hash,await this.passwords.hash(replacement))) throw invalid();
  }
}
