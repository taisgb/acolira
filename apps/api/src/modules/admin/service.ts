import type pg from 'pg';
import { v7 } from 'uuid';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { CryptoService,Envelope } from '../../infrastructure/crypto/service.js';
import { AuthRepository,type SessionResult } from '../auth/repository.js';
import { PasswordService } from '../auth/passwords.js';
import { TokenService,newRefreshToken,hashRefreshToken } from '../auth/tokens.js';
import type { AuthConfig } from '../auth/config.js';
import { AppError } from '../../shared/errors.js';
import { verifyTotp } from './totp.js';
import { feedbackCategorySchema,feedbackRoleSchema,feedbackStatusSchema,type FeedbackStatus } from '../feedback/contracts.js';
export type AdminResource='users'|'relationships'|'invitations'|'plans'|'subscriptions'|'audit';
const feedbackRow=z.strictObject({id:z.uuid(),user_role:feedbackRoleSchema,category:feedbackCategorySchema,has_message:z.boolean(),route:z.string().nullable(),client_version:z.string().nullable(),contact_allowed:z.boolean(),status:feedbackStatusSchema,created_at:z.iso.datetime({offset:true}),updated_at:z.iso.datetime({offset:true})});
const feedbackRevealRow=z.strictObject({id:z.uuid(),user_id:z.uuid(),message_encrypted:z.unknown(),contact_allowed:z.boolean()});
export class AdminService {
 private readonly credentials:AuthRepository;private readonly tokens:TokenService;
 private constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly config:AuthConfig,private readonly passwords:PasswordService){this.credentials=new AuthRepository(pool);this.tokens=new TokenService(config);}
 static async create(pool:pg.Pool,crypto:CryptoService,config:AuthConfig){return new AdminService(pool,crypto,config,await PasswordService.create());}
 async login(email:string,password:string,code:string){
  const credential=await this.credentials.credentials(email);const matched=await this.passwords.verify(credential?.password_hash,password);
  const fail=async()=>{await this.credentials.loginFailure(email);throw new AppError('INVALID_CREDENTIALS',401);};
  if(!credential||!matched||credential.locked||credential.status!=='ACTIVE'||credential.role!=='ADMIN')return fail();
  const m=(await this.pool.query<{user_id:string;secret_encrypted:Envelope;generation:string}>('SELECT * FROM auth_api.lookup_admin_mfa($1)',[email])).rows[0];
  if(!m)return fail();
  const secret=await this.crypto.decrypt(m.secret_encrypted,{resource:'admin-mfa',patientId:m.user_id,id:m.generation});
  const counter=verifyTotp(secret,code);if(counter===null)return fail();
  const refreshToken=newRefreshToken();
  const session=(await this.pool.query<SessionResult>('SELECT * FROM auth_api.create_admin_session($1,$2,$3,$4,$5,$6)',[m.user_id,credential.password_hash,m.generation,counter,v7(),hashRefreshToken(refreshToken)])).rows[0];
  if(!session)return fail();
  return {accessToken:await this.tokens.issue({userId:session.user_id,role:'ADMIN'},session.session_id),refreshToken,tokenType:'Bearer' as const,expiresIn:this.config.ACCESS_TOKEN_TTL_SECONDS,refreshExpiresAt:session.expires_at.toISOString()};
 }
 private async query(identity:Identity,sql:string,params:unknown[]=[]):Promise<unknown>{
  authorize('admin.manage',identity);if(!identity.sessionId)throw new AppError('ACCESS_DENIED',403);
  try{return await withIdentity(this.pool,identity,async c=>(await c.query<{result:unknown}>(sql,params)).rows[0]?.result);}
  catch(error){if(z.object({code:z.literal('42501')}).safeParse(error).success)throw new AppError('ACCESS_DENIED',403);throw error;}
 }
 list(identity:Identity,resource:AdminResource,limit:number,offset:number){return this.query(identity,'SELECT admin_api.list($1,$2,$3) AS result',[resource,limit,offset]);}
 async listFeedback(identity:Identity,filters:{status:FeedbackStatus|undefined;category:'BUG'|'CONFUSING'|'SUGGESTION'|'POSITIVE'|'OTHER'|undefined;role:'PATIENT'|'PSYCHOLOGIST'|undefined;limit:number;offset:number}){
  const rows=z.array(feedbackRow).parse(await this.query(identity,'SELECT admin_api.list_product_feedback($1,$2,$3,$4,$5) AS result',[filters.status??null,filters.category??null,filters.role??null,filters.limit,filters.offset]));
  return rows.map(row=>({id:row.id,userRole:row.user_role,category:row.category,hasMessage:row.has_message,route:row.route,clientVersion:row.client_version,contactAllowed:row.contact_allowed,status:row.status,createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString()}));
 }
 // The reason code/justification are persisted in the audit log by the database function (same transaction); the text never is.
 async revealFeedback(identity:Identity,id:string,reasonCode:string,justification?:string){
  const raw=await this.query(identity,'SELECT admin_api.reveal_product_feedback($1,$2,$3) AS result',[id,reasonCode,justification??null]);
  if(!raw)throw new AppError('RESOURCE_NOT_FOUND',404);
  const row=feedbackRevealRow.parse(raw);
  return {id:row.id,userId:row.user_id,message:await this.crypto.decrypt(row.message_encrypted,{resource:'product-feedback',patientId:row.user_id,id:row.id}),revealedAt:new Date().toISOString()};
 }
 async setFeedbackStatus(identity:Identity,id:string,status:FeedbackStatus){if(!await this.query(identity,'SELECT admin_api.set_product_feedback_status($1,$2) AS result',[id,status]))throw new AppError('RESOURCE_NOT_FOUND',404);}
 workerStatus(identity:Identity,limit:number,offset:number){return this.query(identity,'SELECT admin_api.worker_status($1,$2) AS result',[limit,offset]);}
 queueOverview(identity:Identity){return this.query(identity,'SELECT admin_api.queue_overview() AS result');}
 overview(identity:Identity){return this.query(identity,'SELECT admin_api.overview() AS result');}
 async setStatus(identity:Identity,id:string,status:'ACTIVE'|'BLOCKED'){if(!await this.query(identity,'SELECT admin_api.set_user_status($1,$2) AS result',[id,status]))throw new AppError('RESOURCE_NOT_FOUND',404);}
 async setGuest(identity:Identity,id:string,enabled:boolean){if(!await this.query(identity,'SELECT admin_api.set_guest($1,$2) AS result',[id,enabled]))throw new AppError('RESOURCE_NOT_FOUND',404);}
 async setBeta(identity:Identity,id:string,enabled:boolean){if(!await this.query(identity,'SELECT admin_api.set_beta($1,$2) AS result',[id,enabled]))throw new AppError('BETA_CHANGE_NOT_ALLOWED',409);}
 async endBeta(identity:Identity){return Number(await this.query(identity,'SELECT admin_api.end_beta() AS result')??0);}
 async extendTrial(identity:Identity,id:string,endsAt:string){if(!await this.query(identity,'SELECT admin_api.extend_trial($1,$2) AS result',[id,endsAt]))throw new AppError('TRIAL_EXTENSION_NOT_ALLOWED',409);}
 async endRelationship(identity:Identity,id:string){if(!await this.query(identity,'SELECT admin_api.end_relationship($1) AS result',[id]))throw new AppError('RESOURCE_NOT_FOUND',404);}
 async cancelInvitation(identity:Identity,id:string){if(!await this.query(identity,'SELECT admin_api.cancel_invitation($1) AS result',[id]))throw new AppError('RESOURCE_NOT_FOUND',404);}
}
