import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {ZodTypeProvider} from 'fastify-type-provider-zod';
import {z} from 'zod';
import type {AccountService} from './service.js';
import {AppError} from '../../shared/errors.js';
import {emailSchema,errorResponses,errorSchema} from '../auth/contracts.js';
const actor=(r:FastifyRequest)=>{if(!r.identity||!r.sessionId)throw new AppError('AUTHENTICATION_REQUIRED',401);return {...r.identity,sessionId:r.sessionId};};
const password=z.string().min(1).max(128);
export function accountRoutes(instance:FastifyInstance,account:AccountService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>(),service=()=>{if(!account)throw new AppError('ACCOUNT_UNAVAILABLE',503);return account;};
 app.post('/api/v1/me/email-change/request',{config:{rateLimit:{max:3,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Reauthenticate and confirm a new mailbox; generic acceptance without account enumeration',body:z.strictObject({currentPassword:password,newEmail:emailSchema}),response:{202:z.strictObject({status:z.literal('accepted')}),...errorResponses}}},async(r,reply)=>{await service().requestEmail(actor(r),r.body.currentPassword,r.body.newEmail);return reply.code(202).send({status:'accepted'});});
 app.post('/api/v1/me/email-change/confirm',{config:{rateLimit:{max:5,timeWindow:'15 minutes'}},schema:{tags:['Account privacy'],summary:'Confirm new address and revoke every session; log in again with the new address',body:z.strictObject({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().confirmEmail(actor(r),r.body.token);return reply.code(204).send(null);});
 app.post('/api/v1/me/data-export',{config:{rateLimit:{max:2,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Patient-only portable JSON; includes retained content and audio metadata, no audio bytes or private storage keys',body:z.strictObject({currentPassword:password}),response:{200:z.record(z.string(),z.unknown()),413:errorSchema,...errorResponses}}},async(r,reply)=>{const data=await service().exportData(actor(r),r.body.currentPassword);return reply.header('Cache-Control','private, no-store').header('Content-Disposition','attachment; filename="acolira-meus-dados.json"').send(data);});
 app.post('/api/v1/me/close-account',{config:{rateLimit:{max:3,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Deactivate access, revoke sessions and relationships; retain data until retention policy is defined. Does not cancel paid billing.',body:z.strictObject({currentPassword:password,confirmDeactivation:z.literal(true),acknowledgeDataRetention:z.literal(true)}),response:{200:z.strictObject({status:z.literal('DEACTIVATED'),dataDisposition:z.literal('RETAINED_PENDING_POLICY')}),...errorResponses}}},r=>service().close(actor(r),r.body.currentPassword));
}
