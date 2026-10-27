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
}
