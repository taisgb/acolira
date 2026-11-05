import {deleteQuery} from '../../shared/sync.js';
import { catalogEtag,matchesEtag } from '../emotions/cache.js';
import { disabledPsychoeducation, psychoeducationEnabled, psychoeducationForActive } from '../emotions/psychoeducation.js';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { authorize } from '../../security/policies.js';
import { emailSchema,errorResponses } from '../auth/contracts.js';
import type { CareServices } from './services.js';
import { accepted,consentView,createdId,emotionView,historicalEmotionView,historyScope,idParams,invitationView,invitationQuery,pageQuery,ownRecordHistoryQuery,patientParams,patientView,psychoeducationResponse,recordCreate,recordUpdate,recordView,relationshipView,sharedRecordParams,tokenBody } from './contracts.js';

const identity=(request:FastifyRequest)=>{if(!request.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return request.identity;};
export function careRoutes(instance:FastifyInstance,care:CareServices|undefined):void {
  const app=instance.withTypeProvider<ZodTypeProvider>();
  const service=()=>{if(!care)throw new AppError('CARE_UNAVAILABLE',503);return care;};
  const noContent={204:z.null(),...errorResponses};
  app.post('/api/v1/invitations/resolve',{config:{public:true,rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags:['Invitations'],security:[],body:tokenBody,response:{200:z.strictObject({state:z.string(),type:z.enum(['PATIENT','BETA']).optional(),email:z.email().optional(),hasAccount:z.boolean().optional(),senderName:z.string().nullable().optional(),expiresAt:z.string().optional()}),...errorResponses}}},async(req,reply)=>{reply.header('Cache-Control','no-store');return service().invitations.inspect(req.body.token);});
  app.post('/api/v1/invitations/redeem',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],body:tokenBody,response:{200:createdId,...errorResponses}}},async req=>service().invitations.redeem(identity(req),req.body.token));
  app.post('/api/v1/admin/beta/invitations',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Administration'],body:z.strictObject({email:emailSchema}),response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.createBeta(identity(req),req.body.email)));
  app.post('/api/v1/auth/email-verification/request',{config:{rateLimit:{max:3,timeWindow:'15 minutes'}},schema:{tags:['Email verification'],summary:'Queue a verification link for the authenticated account email',response:{202:accepted,...errorResponses}}},async(req,reply)=>{await service().verification.request(identity(req));return reply.code(202).send({status:'accepted'});});
  app.post('/api/v1/auth/email-verification/confirm',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Email verification'],summary:'Confirm mailbox ownership with an expiring single-use token',body:tokenBody,response:noContent}},async(req,reply)=>{await service().verification.confirm(identity(req),req.body.token);return reply.code(204).send(null);});
  app.get('/api/v1/emotions',{schema:{tags:['Emotions'],summary:'Official active taxonomy; authenticated private cache with mandatory revalidation',response:{200:z.array(emotionView),304:z.null().optional(),...errorResponses}}},async(req,reply)=>{
    const actor=identity(req);authorize('emotions.read',actor);const catalog=await service().repository.emotions(actor),etag=catalogEtag(catalog);
    reply.header('ETag',etag).header('Cache-Control','private, no-cache').header('Vary','Authorization, Origin');
    if(matchesEtag(req.headers['if-none-match'],etag))return reply.code(304).send(undefined);
    return catalog;
  });
  app.get('/api/v1/emotions/history',{schema:{tags:['Emotions'],summary:'Authenticated catalog metadata including retired identities; never use for new choices',response:{200:z.array(historicalEmotionView),...errorResponses}}},async(req,reply)=>{
    const actor=identity(req);authorize('emotions.read',actor);
    reply.header('Cache-Control','private, no-store').header('Vary','Authorization, Origin');
    return service().repository.historicalEmotions(actor);
  });
  app.get('/api/v1/emotions/psychoeducation',{
    config:{rateLimit:{max:60,timeWindow:'1 minute'}},
    schema:{tags:['Emotions'],summary:'Patient-only informational explanations of active emotions',
      response:{200:psychoeducationResponse,...errorResponses}},
  },async(req,reply)=>{
    reply.header('Cache-Control','private, no-store').header('Vary','Authorization, Origin');
    const actor=identity(req);
    authorize('records.own',actor); // only PATIENT, not psychologist or administrator
    if(!psychoeducationEnabled())return disabledPsychoeducation();
    // Database visibility is authoritative: retired variants are not selectable or explained here.
    const active=await service().repository.emotions(actor);
    return psychoeducationForActive(active);
  });
  app.post('/api/v1/invitations',{config:{rateLimit:{max:5,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],summary:'Create an invitation and queue its email; token is never returned to the psychologist',body:z.strictObject({email:emailSchema}),response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.create(identity(req),req.body.email)));
  app.get('/api/v1/invitations',{schema:{tags:['Invitations'],querystring:invitationQuery,response:{200:z.array(invitationView),...errorResponses}}},async req=>service().invitations.list(identity(req),req.query));
  app.delete('/api/v1/invitations/:id',{schema:{tags:['Invitations'],params:idParams,response:noContent}},async(req,reply)=>{await service().invitations.cancel(identity(req),req.params.id);return reply.code(204).send(null);});
  app.post('/api/v1/invitations/accept',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],summary:'Patient explicitly accepts; verified email must match the recipient',body:tokenBody,response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.accept(identity(req),req.body.token)));
  app.get('/api/v1/relationships',{schema:{tags:['Relationships'],querystring:pageQuery,response:{200:z.array(relationshipView),...errorResponses}}},async req=>service().relationships.list(identity(req),req.query));
  app.get('/api/v1/relationships/:id',{schema:{tags:['Relationships'],params:idParams,response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.get(identity(req),req.params.id));
  app.post('/api/v1/relationships/:id/end',{schema:{tags:['Relationships'],summary:'End or revoke the relationship without deleting the patient or their records',params:idParams,response:noContent}},async(req,reply)=>{await service().relationships.end(identity(req),req.params.id);return reply.code(204).send(null);});
  app.put('/api/v1/relationships/:id/history-consent',{schema:{tags:['Consents'],summary:'Patient sets the explicit historical access boundary relative to the relationship start',params:idParams,body:z.strictObject({scope:historyScope}),response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.setConsent(identity(req),req.params.id,req.body.scope));
  app.delete('/api/v1/relationships/:id/history-consent',{schema:{tags:['Consents'],summary:'Revoke historical access; restore the original relationship start boundary',params:idParams,response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.setConsent(identity(req),req.params.id,'NONE'));
  app.get('/api/v1/consents',{schema:{tags:['Consents'],querystring:pageQuery,response:{200:z.array(consentView),...errorResponses}}},async req=>service().relationships.consents(identity(req),req.query));
  // Limited, aggregated overview. Clinical notes and free text are never exposed here.
  app.get('/api/v1/psychologist/dashboard', {
    schema: {tags: ['Psychologist'], summary: 'Own active patients and consent-scoped emotional activity',
      response: {200: z.strictObject({
        patientCount: z.number().int().nonnegative(),
        pendingInvitationCount: z.number().int().nonnegative(),
        recordCount24Hours: z.number().int().nonnegative(),
        assignedToolCount: z.number().int().nonnegative(),
        recordCount30Days: z.number().int().nonnegative(),
        patients: z.array(z.strictObject({id:z.uuid(),displayName:z.string(),lastRecordedAt:z.iso.datetime().nullable(),recordsThisWeek:z.number().int().nonnegative()})),
        daily: z.array(z.strictObject({date:z.iso.date(),recordCount:z.number().int().nonnegative(),meanIntensity:z.number().min(1).max(5)})),
        recent: z.array(z.strictObject({id:z.uuid(),patientId:z.uuid(),patientName:z.string(),emotionName:z.string(),emotionCode:z.string(),intensity:z.number().int().min(1).max(5),occurredAt:z.iso.datetime()})),
      }), ...errorResponses}},
  }, async req => {
    const actor = identity(req);
    await service().entitlements.requireAccess(actor);
    return service().dashboard.overview(actor);
  });
  const patientListOverviewQuery = z.strictObject({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10000).default(0),
    search: z.string().trim().max(100).default(''),
    activity: z.enum(['ALL','WITH_RECORDS','WITHOUT_RECORDS']).default('ALL'),
    sort: z.enum(['RECENT','NAME','FREQUENCY']).default('RECENT'),
  });
  app.get('/api/v1/psychologist/patients/overview', {
    schema: {tags: ['Psychologist'], summary: 'Consent-scoped per-patient activity and emotion distribution (30 days)',
      querystring: patientListOverviewQuery,
      response: {200: z.strictObject({
        total: z.number().int().nonnegative(),
        counts: z.strictObject({all: z.number().int().nonnegative(), withRecords: z.number().int().nonnegative(), withoutRecords: z.number().int().nonnegative()}),
        patients: z.array(z.strictObject({
          id: z.uuid(), relationshipId: z.uuid(), displayName: z.string(),
          lastRecordedAt: z.iso.datetime().nullable(),
          recordsThisWeek: z.number().int().nonnegative(),
          records30Days: z.number().int().nonnegative(),
          dailyCounts: z.array(z.number().int().nonnegative()).length(7),
          topEmotions: z.array(z.strictObject({
            code: z.string(), name: z.string(), count: z.number().int().nonnegative(),
          })).max(3),
        })),
      }), ...errorResponses}},
  }, async req => {
    const actor = identity(req);
    authorize('clinical.read', actor);
    await service().entitlements.requireAccess(actor);
    return service().patientList.list(actor, req.query);
  });
  app.get('/api/v1/psychologist/patients',{schema:{tags:['Psychologist'],querystring:pageQuery,response:{200:z.array(patientView),...errorResponses}}},async req=>service().relationships.patients(identity(req),req.query));
  const professionalRecordTimelineQuery = pageQuery.extend({
    from: z.iso.datetime({offset:true}).optional(),
    emotionId: z.uuid().optional(),
  });
  app.get('/api/v1/psychologist/patients/:patientId/emotional-records',{
    schema:{tags:['Psychologist'],params:patientParams,querystring:professionalRecordTimelineQuery,
      response:{200:z.array(recordView),...errorResponses}},
  },async req=>service().records.shared(identity(req),req.params.patientId,{
      limit: req.query.limit,
      offset: req.query.offset,
      ...(req.query.from !== undefined ? { from: req.query.from } : {}),
      ...(req.query.emotionId !== undefined ? { emotionId: req.query.emotionId } : {}),
    }));
  app.get('/api/v1/psychologist/patients/:patientId/emotional-records/:id',{schema:{tags:['Psychologist'],params:sharedRecordParams,response:{200:recordView,...errorResponses}}},async req=>(await service().records.shared(identity(req),req.params.patientId,{limit:1,offset:0},req.params.id))[0]!);
  app.post('/api/v1/emotional-records',{schema:{tags:['Emotional records'],body:recordCreate,response:{201:recordView,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().records.create(identity(req),req.body)));
  app.get('/api/v1/emotional-records',{schema:{tags:['Emotional records'],querystring:ownRecordHistoryQuery,response:{200:z.array(recordView),...errorResponses}}},async req=>service().records.list(identity(req),{
    limit:req.query.limit,offset:req.query.offset,
    ...(req.query.from !== undefined ? {from:req.query.from} : {}),
    ...(req.query.emotionId !== undefined ? {emotionId:req.query.emotionId} : {}),
    ...(req.query.contextTag !== undefined ? {contextTag:req.query.contextTag} : {}),
    ...(req.query.intensity !== undefined ? {intensity:req.query.intensity} : {}),
  }));
  app.get('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],params:idParams,response:{200:recordView,...errorResponses}}},async req=>service().records.get(identity(req),req.params.id));
  app.patch('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],summary:'Patient updates own record; owner and occurrence date are immutable',params:idParams,body:recordUpdate,response:{200:recordView,...errorResponses}}},async req=>service().records.update(identity(req),req.params.id,req.body));
  app.delete('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],params:idParams,querystring:deleteQuery,response:noContent}},async(req,reply)=>{await service().records.remove(identity(req),req.params.id,req.query);return reply.code(204).send(null);});
}
