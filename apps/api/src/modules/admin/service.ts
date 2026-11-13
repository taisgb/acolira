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
import { planAccessView,type PlanAccessView } from './plan-access-contracts.js';
import { feedbackCategorySchema,feedbackRetentionRuleSchema,feedbackRoleSchema,feedbackStatusSchema,type FeedbackStatus } from '../feedback/contracts.js';
export type AdminResource='users'|'relationships'|'invitations'|'plans'|'subscriptions'|'audit';
const feedbackRow=z.strictObject({id:z.uuid(),user_role:feedbackRoleSchema,category:feedbackCategorySchema,has_message:z.boolean(),route:z.string().nullable(),client_version:z.string().nullable(),contact_allowed:z.boolean(),status:feedbackStatusSchema,created_at:z.iso.datetime({offset:true}),updated_at:z.iso.datetime({offset:true}),resolved_at:z.iso.datetime({offset:true}).nullable(),purge_due_at:z.iso.datetime({offset:true}).nullable()});
const iso=(value:string|null)=>value===null?null:new Date(value).toISOString();
const retentionRow=z.strictObject({summary:z.strictObject({reference_at:z.iso.datetime({offset:true}),resolved_days:z.number().int(),new_days:z.number().int(),total_with_message:z.number().int(),not_subject:z.number().int(),would_purge_now:z.number().int(),would_purge_now_resolved:z.number().int(),would_purge_now_new:z.number().int(),due_next_30_days:z.number().int(),due_next_30_days_resolved:z.number().int(),due_next_30_days_new:z.number().int()}),items:z.array(z.strictObject({id:z.uuid(),status:feedbackStatusSchema,category:feedbackCategorySchema,rule:feedbackRetentionRuleSchema,purge_due_at:z.iso.datetime({offset:true}).nullable(),would_purge_now:z.boolean()}))});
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
  return rows.map(row=>({id:row.id,userRole:row.user_role,category:row.category,hasMessage:row.has_message,route:row.route,clientVersion:row.client_version,contactAllowed:row.contact_allowed,status:row.status,createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString(),resolvedAt:iso(row.resolved_at),purgeDueAt:iso(row.purge_due_at)}));
 }
 // Phase 1 retention (simulation only): read-only database function; nothing is removed. Phase 2 (deletion) is not implemented;
 // prerequisites: legal validation, backup retention (initial target 30 days) and a restore test.
 async simulateFeedbackRetention(identity:Identity,limit:number,offset:number){
  const row=retentionRow.parse(await this.query(identity,'SELECT admin_api.simulate_product_feedback_retention($1,$2) AS result',[limit,offset]));
  const s=row.summary;
  return {simulation:true as const,summary:{referenceAt:new Date(s.reference_at).toISOString(),resolvedDays:s.resolved_days,newDays:s.new_days,totalWithMessage:s.total_with_message,notSubject:s.not_subject,wouldPurgeNow:s.would_purge_now,wouldPurgeNowByRule:{RESOLVED_90D:s.would_purge_now_resolved,NEW_180D:s.would_purge_now_new},dueNext30Days:s.due_next_30_days,dueNext30DaysByRule:{RESOLVED_90D:s.due_next_30_days_resolved,NEW_180D:s.due_next_30_days_new}},items:row.items.map(i=>({id:i.id,status:i.status,category:i.category,rule:i.rule,purgeDueAt:iso(i.purge_due_at),wouldPurgeNow:i.would_purge_now}))};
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
 // Acesso e plano: leitura (ADMIN com MFA) e escritas (ADMIN com MFA + permissao PLAN_GRANTS, verificadas no banco).
 // Falhas de validacao do banco (22023) viram 400; ausencia da permissao vira 403 PLAN_GRANTS_REQUIRED.
 private async planQuery(identity:Identity,sql:string,params:unknown[]):Promise<unknown>{
  authorize('admin.manage',identity);if(!identity.sessionId)throw new AppError('ACCESS_DENIED',403);
  try{return await withIdentity(this.pool,identity,async c=>(await c.query<{result:unknown}>(sql,params)).rows[0]?.result);}
  catch(error){
   const e=z.object({code:z.string().optional(),message:z.string().optional()}).safeParse(error);
   if(e.success&&e.data.code==='22023')throw new AppError('VALIDATION_ERROR',400);
   if(e.success&&e.data.code==='42501')throw new AppError(e.data.message==='plan grants permission required'?'PLAN_GRANTS_REQUIRED':'ACCESS_DENIED',403);
   throw error;
  }
 }
 private planOutcome(raw:unknown){
  const result=z.looseObject({code:z.string()}).parse(raw);
  const failures:Record<string,AppError>={PSYCHOLOGIST_NOT_FOUND:new AppError('RESOURCE_NOT_FOUND',404),GRANT_NOT_FOUND:new AppError('RESOURCE_NOT_FOUND',404),PLAN_NOT_GRANTABLE:new AppError('PLAN_NOT_GRANTABLE',422),GRANT_OVERLAP:new AppError('GRANT_OVERLAP',409),GRANT_NOT_ACTIVE:new AppError('GRANT_NOT_ACTIVE',409),NO_INDIVIDUAL_LIMIT:new AppError('NO_INDIVIDUAL_LIMIT',409)};
  if(result.code==='OK')return result;
  throw failures[result.code]??new AppError('PLAN_CHANGE_FAILED',409);
 }
 async hasPlanGrants(identity:Identity){return {planGrants:Boolean(await this.planQuery(identity,'SELECT admin_api.has_plan_grants() AS result',[]))};}
 async planAccess(identity:Identity,psychologistId:string):Promise<PlanAccessView>{
  const raw=await this.planQuery(identity,'SELECT admin_api.plan_access($1) AS result',[psychologistId]);
  if(!raw)throw new AppError('RESOURCE_NOT_FOUND',404);
  return planAccessView.parse(raw);
 }
 async createPlanGrant(identity:Identity,psychologistId:string,body:{planId:string;startsAt?:string|undefined;endsAt?:string|undefined;reasonCode:string;justification:string}){
  const result=this.planOutcome(await this.planQuery(identity,'SELECT admin_api.create_plan_grant($1,$2,$3,$4,$5,$6) AS result',[psychologistId,body.planId,body.startsAt??null,body.endsAt??null,body.reasonCode,body.justification]));
  return {id:z.uuid().parse(result.id)};
 }
 async revokePlanGrant(identity:Identity,grantId:string,body:{reasonCode:string;justification:string}){this.planOutcome(await this.planQuery(identity,'SELECT admin_api.revoke_plan_grant($1,$2,$3) AS result',[grantId,body.reasonCode,body.justification]));}
 async setPatientLimit(identity:Identity,psychologistId:string,body:{limit:number;reasonCode:string;justification:string}){
  const result=this.planOutcome(await this.planQuery(identity,'SELECT admin_api.set_patient_limit($1,$2,$3,$4) AS result',[psychologistId,body.limit,body.reasonCode,body.justification]));
  return {effectiveLimit:z.number().int().parse(result.effectiveLimit)};
 }
 async clearPatientLimit(identity:Identity,psychologistId:string,body:{reasonCode:string;justification:string}){
  const result=this.planOutcome(await this.planQuery(identity,'SELECT admin_api.clear_patient_limit($1,$2,$3) AS result',[psychologistId,body.reasonCode,body.justification]));
  return {effectiveLimit:z.number().int().parse(result.effectiveLimit)};
 }
}
