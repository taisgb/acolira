import {queueOverview,workerStatus} from './queue-contracts.js';
import { z } from 'zod';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { errorResponses,loginSchema,tokensSchema } from '../auth/contracts.js';
import { AppError } from '../../shared/errors.js';
import type { AdminService } from './service.js';
import { feedbackCategorySchema,feedbackRoleSchema,feedbackRevealRequestSchema,feedbackRevealSchema,feedbackStatusSchema,feedbackSummarySchema } from '../feedback/contracts.js';
const page=z.strictObject({limit:z.coerce.number().int().min(1).max(100).default(25),offset:z.coerce.number().int().min(0).max(100000).default(0)});
const date=z.iso.datetime({offset:true});const id=z.uuid();const params=z.strictObject({id});
const actor=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
const schemas={
 users:z.strictObject({id,email:z.email(),role:z.enum(['PATIENT','PSYCHOLOGIST','ADMIN']),status:z.enum(['ACTIVE','BLOCKED']),display_name:z.string(),created_at:date}),
 relationships:z.strictObject({id,psychologist_id:id,patient_id:id,status:z.enum(['PENDING','ACTIVE','ENDED','REVOKED']),started_at:date,ended_at:date.nullable()}),
 invitations:z.strictObject({id,psychologist_id:id.nullable(),status:z.enum(['PENDING','ACCEPTED','EXPIRED','CANCELED']),expires_at:date,created_at:date}),
 subscriptions:z.strictObject({id,psychologist_id:id,plan_code:z.string(),status:z.enum(['TRIALING','ACTIVE','PAST_DUE','CANCELED','EXPIRED','SUSPENDED','GUEST','BETA']),trial_ends_at:date,current_period_end:date.nullable(),billing_cycle:z.enum(['MONTHLY','ANNUAL']).nullable(),amount:z.number().int(),currency:z.literal('BRL')}),
 plans:z.strictObject({id,code:z.string(),name:z.string(),kind:z.enum(['TRIAL','PAID','GUEST','BETA']),active:z.boolean(),public:z.boolean(),checkout_enabled:z.boolean(),trial_days:z.number().int().nullable(),patient_limit:z.number().int(),features:z.record(z.string(),z.boolean()),prices:z.array(z.strictObject({billingCycle:z.enum(['MONTHLY','ANNUAL']),amount:z.number().int(),currency:z.literal('BRL'),active:z.boolean()}))}),
 audit:z.strictObject({id,actor_user_id:id.nullable(),action:z.string(),resource_type:z.string(),resource_id:id.nullable(),created_at:date}),
};
export function adminRoutes(instance:FastifyInstance,admin:AdminService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!admin)throw new AppError('ADMIN_UNAVAILABLE',503);return admin;};
 app.post('/api/v1/admin/auth/login',{config:{public:true,rateLimit:{max:10,timeWindow:'1 minute'}},schema:{tags:['Admin MFA'],security:[],body:loginSchema.extend({code:z.string().regex(/^\d{6}$/)}),response:{200:tokensSchema,...errorResponses}}},r=>service().login(r.body.email,r.body.password,r.body.code));
 for(const resource of ['users','relationships','invitations','subscriptions','plans','audit'] as const){
  app.get(`/api/v1/admin/${resource}`,{schema:{tags:['Administration'],querystring:page,response:{200:z.array(schemas[resource]),...errorResponses}}},async r=>z.array(schemas[resource]).parse(await service().list(actor(r),resource,r.query.limit,r.query.offset)));
 }
 app.get('/api/v1/admin/background-jobs/overview',{config:{rateLimit:{max:10,timeWindow:'1 minute'}},schema:{tags:['Administration'],summary:'Operational queue counts only; live ADMIN MFA session required',querystring:z.strictObject({}),response:{200:queueOverview,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','no-store');return queueOverview.parse(await service().queueOverview(actor(r)));});
 app.get('/api/v1/admin/background-jobs/workers',{config:{rateLimit:{max:10,timeWindow:'1 minute'}},schema:{tags:['Administration'],summary:'Persisted worker heartbeat and cycle status; live ADMIN MFA required',querystring:page,response:{200:workerStatus,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','no-store');return workerStatus.parse(await service().workerStatus(actor(r),r.query.limit,r.query.offset));});
 const count=z.number().int().nonnegative();
 const overview=z.strictObject({patients:count,psychologists:count,activeRelationships:count,currentTrials:count,betaSubscriptions:count,guestSubscriptions:count,activePaidSubscriptions:count,contractedMrrCents:count,currency:z.literal('BRL')});
 app.get('/api/v1/admin/overview',{schema:{tags:['Administration'],response:{200:overview,...errorResponses}}},async r=>overview.parse(await service().overview(actor(r))));
 const feedbackQuery=page.extend({status:feedbackStatusSchema.optional(),category:feedbackCategorySchema.optional(),role:feedbackRoleSchema.optional()});
 app.get('/api/v1/admin/feedback',{schema:{tags:['Administration'],summary:'List product/beta feedback metadata only (no free text, no author id); the text is available only through the audited reveal endpoint',querystring:feedbackQuery,response:{200:z.array(feedbackSummarySchema),...errorResponses}}},async r=>z.array(feedbackSummarySchema).parse(await service().listFeedback(actor(r),{status:r.query.status,category:r.query.category,role:r.query.role,limit:r.query.limit,offset:r.query.offset})));
 app.post('/api/v1/admin/feedback/:id/reveal',{config:{rateLimit:{max:5,timeWindow:'1 minute'}},schema:{tags:['Administration'],summary:'Exceptional, audited reveal of one feedback free text (may contain clinical content); live ADMIN MFA session and a predefined reasonCode are required (justification 10-200 characters: mandatory for OTHER, optional otherwise). The reason code and justification are audited, the text never is.',params,body:feedbackRevealRequestSchema,response:{200:feedbackRevealSchema,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','no-store');return feedbackRevealSchema.parse(await service().revealFeedback(actor(r),r.params.id,r.body.reasonCode,r.body.justification));});
 app.patch('/api/v1/admin/feedback/:id',{schema:{tags:['Administration'],params,body:z.strictObject({status:feedbackStatusSchema}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().setFeedbackStatus(actor(r),r.params.id,r.body.status);return reply.code(204).send(null);});
 app.patch('/api/v1/admin/users/:id/status',{schema:{tags:['Administration'],params,body:z.strictObject({status:z.enum(['ACTIVE','BLOCKED'])}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().setStatus(actor(r),r.params.id,r.body.status);return reply.code(204).send(null);});
 app.put('/api/v1/admin/subscriptions/:id/guest',{schema:{tags:['Administration'],params,body:z.strictObject({enabled:z.boolean()}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().setGuest(actor(r),r.params.id,r.body.enabled);return reply.code(204).send(null);});
 app.put('/api/v1/admin/subscriptions/:id/beta',{schema:{tags:['Administration'],summary:'Assign or individually end the internal BETA plan; ending migrates BETA to a fresh 30-day Trial',params,body:z.strictObject({enabled:z.boolean()}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().setBeta(actor(r),r.params.id,r.body.enabled);return reply.code(204).send(null);});
 app.post('/api/v1/admin/beta/end',{schema:{tags:['Administration'],summary:'Idempotently end all active BETA subscriptions and migrate them to fresh 30-day Trials',body:z.strictObject({}),response:{200:z.strictObject({migrated:z.number().int().nonnegative()}),...errorResponses}}},async r=>({migrated:await service().endBeta(actor(r))}));
 app.post('/api/v1/admin/subscriptions/:id/extend-trial',{schema:{tags:['Administration'],params,body:z.strictObject({endsAt:z.iso.datetime()}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().extendTrial(actor(r),r.params.id,r.body.endsAt);return reply.code(204).send(null);});
 app.post('/api/v1/admin/relationships/:id/end',{schema:{tags:['Administration'],params,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().endRelationship(actor(r),r.params.id);return reply.code(204).send(null);});
 app.post('/api/v1/admin/invitations/:id/cancel',{schema:{tags:['Administration'],params,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().cancelInvitation(actor(r),r.params.id);return reply.code(204).send(null);});
}
