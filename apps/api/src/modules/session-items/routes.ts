import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {clientId,mutationFields,deleteQuery} from '../../shared/sync.js';
import { AppError } from '../../shared/errors.js';
import { errorResponses } from '../auth/contracts.js';
import { idParams,pageQuery } from '../care/contracts.js';
import type { SessionItemService } from './service.js';
const actor=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
const creationFields={clientGeneratedId:clientId.optional(),operationId:clientId.optional(),authoredAt:z.iso.datetime({offset:true}).optional()};
const textBody=z.strictObject({content:z.string().min(1).max(10000),...creationFields}).refine(v=>!v.clientGeneratedId||Boolean(v.authoredAt),{message:'authoredAt required with clientGeneratedId'});
const textUpdate=z.strictObject({content:z.string().min(1).max(10000),...mutationFields});
const audioQuery=z.strictObject(creationFields).refine(v=>!v.clientGeneratedId||Boolean(v.authoredAt),{message:'authoredAt required with clientGeneratedId'});
const view=z.strictObject({clientGeneratedId:z.uuid().nullable(),version:z.number().int(),authoredAt:z.iso.datetime(),id:z.uuid(),patientId:z.uuid(),type:z.enum(['TEXT','AUDIO']),content:z.string().nullable(),durationSeconds:z.number().nullable(),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime(),discussedAt:z.iso.datetime().nullable(),audioExpired:z.boolean(),audioExpiresAt:z.iso.datetime().nullable()});
export function sessionItemRoutes(instance:FastifyInstance,items:SessionItemService|undefined) {
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!items)throw new AppError('SESSION_ITEMS_UNAVAILABLE',503);return items;};
 app.addContentTypeParser('audio/wav',{parseAs:'buffer',bodyLimit:5242880},(_request,body,done)=>done(null,body));
 app.post('/api/v1/session-items',{schema:{tags:['Session items'],summary:'Create a next-session item for the patient and their actively linked psychologist',body:textBody,response:{201:view,...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().text(actor(r),r.body.content,r.body)));
 app.post('/api/v1/session-items/audio',{bodyLimit:5242880,config:{rateLimit:{max:5,timeWindow:'1 minute'}},schema:{tags:['Session items'],summary:'PCM 16-bit WAV, maximum 60 seconds; active professional audio entitlement required',headers:z.object({'content-type':z.literal('audio/wav')}),querystring:audioQuery,response:{201:z.strictObject({id:z.uuid(),durationSeconds:z.number().max(60),clientGeneratedId:z.uuid().nullable(),version:z.number().int(),authoredAt:z.iso.datetime(),createdAt:z.iso.datetime()}),...errorResponses}}},async(r,reply)=>{
  if(!Buffer.isBuffer(r.body))throw new AppError('INVALID_AUDIO',400);return reply.code(201).send(await service().audio(actor(r),r.body,r.query));
 });
 app.get('/api/v1/session-items/capabilities',{schema:{tags:['Session items'],summary:'Patient capabilities derived from active professional entitlements; no billing metadata is exposed',response:{200:z.strictObject({canCreateAudio:z.boolean(),canManageDiscussion:z.boolean(),audioDailyLimit:z.number().int(),audioUsedToday:z.number().int()}),...errorResponses}}},async(r,reply)=>{reply.header('cache-control','private, no-store');return service().capabilities(actor(r));});
 const professionalParams=z.strictObject({patientId:z.uuid()});
 const professionalAudioParams=z.strictObject({patientId:z.uuid(),id:z.uuid()});
 // Optional lower bound (authoredAt) for the session-preparation period filter; RLS still applies.
 const sharedQuery=pageQuery.extend({from:z.iso.datetime({offset:true}).optional()});
 const sharedView=z.strictObject({id:z.uuid(),type:z.enum(['TEXT','AUDIO']),content:z.string().nullable(),durationSeconds:z.number().nullable(),authoredAt:z.iso.datetime(),createdAt:z.iso.datetime(),discussedAt:z.iso.datetime().nullable(),audioExpired:z.boolean(),audioExpiresAt:z.iso.datetime().nullable()});
 app.get('/api/v1/psychologist/patients/:patientId/session-items',{
  schema:{tags:['Session items'],summary:'Next-session content shared with the actively linked psychologist, scoped by history consent',params:professionalParams,querystring:sharedQuery,response:{200:z.array(sharedView),...errorResponses}}
 },async(r,reply)=>{reply.header('Cache-Control','private, no-store');return service().shared(actor(r),r.params.patientId,r.query.limit,r.query.offset,r.query.from);});
 app.post('/api/v1/psychologist/patients/:patientId/session-items/:id/audio-url',{
  schema:{tags:['Session items'],summary:'Temporary link for authorized next-session audio',params:professionalAudioParams,response:{200:z.strictObject({url:z.url(),expiresIn:z.literal(60)}),...errorResponses}}
 },async(r,reply)=>{reply.header('Cache-Control','private, no-store');return service().sharedAudio(actor(r),r.params.patientId,r.params.id);});

 // Audio is returned only after authentication and a fresh RLS check. No signed URL is issued.
 app.get('/api/v1/psychologist/patients/:patientId/session-items/:id/audio',{
  schema:{tags:['Session items'],summary:'Authenticated professional audio stream',params:professionalAudioParams}
 },async(r,reply)=>{
  const audio=await service().sharedAudioStream(actor(r),r.params.patientId,r.params.id);
  reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').header('Content-Length',audio.size).type(audio.contentType);
  return reply.send(audio.body);
 });
 app.get('/api/v1/session-items/:id/audio',{
  schema:{tags:['Session items'],summary:'Authenticated patient audio stream',params:idParams}
 },async(r,reply)=>{
  const audio=await service().ownAudioStream(actor(r),r.params.id);
  reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').header('Content-Length',audio.size).type(audio.contentType);
  return reply.send(audio.body);
 });
 // Register the static endpoint before the dynamic /:id route.
 app.get('/api/v1/session-items/counts', {
  schema: {
   tags: ['Session items'],
   summary: 'Exact counts of pending and discussed items for the authenticated patient',
   response: {
    200: z.strictObject({
     pending: z.number().int().nonnegative(),
     done: z.number().int().nonnegative(),
    }),
    ...errorResponses,
   },
  },
 }, async (r, reply) => {
  reply.header('Cache-Control', 'private, no-store');
  return service().counts(actor(r));
 });
 const listQuery=pageQuery.extend({discussion:z.enum(['pending','done']).optional()});
 app.get('/api/v1/session-items',{schema:{tags:['Session items'],querystring:listQuery,response:{200:z.array(view),...errorResponses}}},r=>service().list(actor(r),actor(r).userId,r.query.limit,r.query.offset,r.query.discussion));
 app.get('/api/v1/session-items/:id',{schema:{tags:['Session items'],params:idParams,response:{200:view,...errorResponses}}},r=>service().get(actor(r),r.params.id));
 app.patch('/api/v1/session-items/:id',{schema:{tags:['Session items'],params:idParams,body:textUpdate,response:{200:view,...errorResponses}}},r=>service().update(actor(r),r.params.id,r.body.content,r.body));
 app.patch('/api/v1/session-items/:id/discussion-status',{schema:{tags:['Session items'],summary:'Patient-only conversation status',params:idParams,body:z.strictObject({discussed:z.boolean(),...mutationFields}),response:{200:view,...errorResponses}}},r=>service().discussion(actor(r),r.params.id,r.body.discussed,r.body));
 app.post('/api/v1/session-items/:id/audio-url',{schema:{tags:['Session items'],params:idParams,response:{200:z.strictObject({url:z.url(),expiresIn:z.literal(60)}),...errorResponses}}},r=>service().download(actor(r),r.params.id));
 app.delete('/api/v1/session-items/:id',{schema:{tags:['Session items'],params:idParams,querystring:deleteQuery,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().remove(actor(r),r.params.id,r.query);return reply.code(204).send(null);});
}
