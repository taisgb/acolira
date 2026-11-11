import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {ZodTypeProvider} from 'fastify-type-provider-zod';
import {z} from 'zod';
import {AppError} from '../../shared/errors.js';
import {errorResponses} from '../auth/contracts.js';
import type {ProfessionalNotificationService} from './service.js';
const kind=z.enum(['LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN']);
const cursor=z.strictObject({before:z.iso.datetime(),beforeId:z.uuid()});
function identity(request:FastifyRequest){
 if(!request.identity||!request.sessionId)throw new AppError('AUTHENTICATION_REQUIRED',401);
 if(request.identity.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
 return {...request.identity,sessionId:request.sessionId};
}
// PATCH /read does not require a request body. Do not attach a Zod body schema:
// otherwise an empty request may be rejected before the role guard runs.
// Check the caller's role first, then reject unexpected input explicitly.
function assertNoReadAttributes(request:FastifyRequest){
 const body:unknown=request.body;
 if(body===undefined)return;
 if(body===null||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length>0){
  throw new AppError('VALIDATION_ERROR',400);
 }
}
export function professionalNotificationRoutes(instance:FastifyInstance,service:ProfessionalNotificationService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();
 const current=()=>{if(!service)throw new AppError('NOTIFICATIONS_UNAVAILABLE',503);return service;};
 app.get('/api/v1/me/notification-preferences',{schema:{tags:['Notifications'],response:{200:z.strictObject({available:z.boolean(),preferences:z.array(z.strictObject({kind,enabled:z.boolean()}))}),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);reply.header('Cache-Control','no-store');return current().preferences(who);
 });
 app.put('/api/v1/me/notification-preferences',{config:{rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags:['Notifications'],body:z.strictObject({kind,enabled:z.boolean()}),response:{204:z.null(),...errorResponses}}},async(req,reply)=>{
  await current().update(identity(req),req.body.kind,req.body.enabled);return reply.code(204).send(null);
 });
 app.get('/api/v1/me/notifications',{schema:{tags:['Notifications'],querystring:z.strictObject({before:z.iso.datetime().optional(),beforeId:z.uuid().optional()}).refine(v=>Boolean(v.before)===Boolean(v.beforeId)),response:{200:z.strictObject({items:z.array(z.strictObject({id:z.uuid(),kind,createdAt:z.iso.datetime(),readAt:z.iso.datetime().nullable(),message:z.string()})),next:cursor.nullable()}),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);reply.header('Cache-Control','no-store');return current().list(who,req.query.before,req.query.beforeId);
 });
 app.patch('/api/v1/me/notifications/:id/read',{schema:{tags:['Notifications'],params:z.strictObject({id:z.uuid()}),response:{204:z.null(),...errorResponses}}},async(req,reply)=>{
  await current().read(identity(req),req.params.id);return reply.code(204).send(null);
 });

 // In-app emotional updates. These do not alter or enable push preferences.
 app.get('/api/v1/me/updates/unread-count',{schema:{tags:['Notifications'],response:{200:z.strictObject({count:z.number().int().nonnegative()}),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);reply.header('Cache-Control','no-store');return current().unreadCount(who);
 });
 app.get('/api/v1/me/emotional-updates',{schema:{tags:['Notifications'],querystring:z.strictObject({before:z.iso.datetime().optional(),beforeId:z.uuid().optional()}).refine(v=>Boolean(v.before)===Boolean(v.beforeId)),response:{200:z.strictObject({
   items:z.array(z.strictObject({id:z.uuid(),recordId:z.uuid(),patientId:z.uuid(),patientName:z.string(),emotionName:z.string(),createdAt:z.iso.datetime(),occurredAt:z.iso.datetime(),readAt:z.iso.datetime().nullable()})),next:cursor.nullable(),
 }),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);reply.header('Cache-Control','no-store');return current().emotionList(who,req.query.before,req.query.beforeId);
 });
 app.patch('/api/v1/me/emotional-updates/:id/read',{config:{rateLimit:{max:60,timeWindow:'1 minute'}},schema:{tags:['Notifications'],params:z.strictObject({id:z.uuid()}),response:{204:z.null(),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);assertNoReadAttributes(req);await current().emotionRead(who,req.params.id);return reply.code(204).send(null);
 });
 app.get('/api/v1/me/session-updates',{schema:{tags:['Notifications'],querystring:z.strictObject({before:z.iso.datetime().optional(),beforeId:z.uuid().optional()}).refine(v=>Boolean(v.before)===Boolean(v.beforeId)),response:{200:z.strictObject({
   items:z.array(z.strictObject({id:z.uuid(),itemId:z.uuid(),patientId:z.uuid(),patientName:z.string(),type:z.enum(['TEXT','AUDIO']),createdAt:z.iso.datetime(),authoredAt:z.iso.datetime(),readAt:z.iso.datetime().nullable()})),next:cursor.nullable(),
 }),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);reply.header('Cache-Control','no-store');return current().sessionList(who,req.query.before,req.query.beforeId);
 });
 app.patch('/api/v1/me/session-updates/:id/read',{config:{rateLimit:{max:60,timeWindow:'1 minute'}},schema:{tags:['Notifications'],params:z.strictObject({id:z.uuid()}),response:{204:z.null(),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);assertNoReadAttributes(req);await current().sessionRead(who,req.params.id);return reply.code(204).send(null);
 });
 app.patch('/api/v1/me/emotional-records/:recordId/read',{config:{rateLimit:{max:60,timeWindow:'1 minute'}},schema:{tags:['Notifications'],params:z.strictObject({recordId:z.uuid()}),response:{204:z.null(),...errorResponses}}},async(req,reply)=>{
  const who=identity(req);assertNoReadAttributes(req);await current().emotionRecordRead(who,req.params.recordId);return reply.code(204).send(null);
 });
}
