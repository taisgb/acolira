import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify';
import type {ZodTypeProvider} from 'fastify-type-provider-zod';
import {z} from 'zod';
import type {AccountService} from './service.js';
import {AppError} from '../../shared/errors.js';
import {emailSchema,errorResponses,errorSchema} from '../auth/contracts.js';
const actor=(r:FastifyRequest)=>{if(!r.identity||!r.sessionId)throw new AppError('AUTHENTICATION_REQUIRED',401);return {...r.identity,sessionId:r.sessionId};};
const password=z.string().min(1).max(128);
export function accountRoutes(instance:FastifyInstance,account:AccountService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>(),service=()=>{if(!account)throw new AppError('ACCOUNT_UNAVAILABLE',503);return account;};
 // Distinct content type avoids overriding the existing professional-logo parser.
 app.addContentTypeParser('application/octet-stream',
   {parseAs:'buffer',bodyLimit:5242880},(_request,body,done)=>done(null,body));
 const patientDetailsSchema=z.strictObject({
   firstName:z.string().trim().min(1).max(100).nullable(),
   lastName:z.string().trim().min(1).max(100).nullable(),
   pronouns:z.enum(['SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY']).nullable(),
   pronounsCustom:z.string().trim().min(1).max(60).nullable()
 });
 app.get('/api/v1/me/patient-details',{
   schema:{tags:['Patient profile'],response:{200:patientDetailsSchema,...errorResponses}}
 },request=>service().patientDetails(actor(request)));
 app.put('/api/v1/me/patient-details',{
   config:{rateLimit:{max:12,timeWindow:'1 minute'}},
   schema:{tags:['Patient profile'],body:patientDetailsSchema,response:{200:patientDetailsSchema,...errorResponses}}
 },request=>service().updatePatientDetails(actor(request),request.body));
 const photoStatus=z.strictObject({available:z.boolean(),version:z.number().int().nonnegative()});
 const photoParams=z.strictObject({patientId:z.uuid()});
 const photoBytes=z.string().meta({format:'binary'});
 app.get('/api/v1/me/patient-photo/status',{
   schema:{tags:['Patient profile'],response:{200:photoStatus,...errorResponses}}
 },(request)=>service().patientPhotoStatus(actor(request)));
 app.get('/api/v1/me/patient-photo',{
   schema:{tags:['Patient profile'],response:{200:photoBytes,...errorResponses}}
 },async(request,reply)=>{
   const photo=await service().readPatientPhoto(actor(request),actor(request).userId);
   return (reply as FastifyReply).type('image/webp')
    .header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').send(photo);
 });
 app.post('/api/v1/me/patient-photo',{
   bodyLimit:5242880,config:{rateLimit:{max:8,timeWindow:'1 hour'}},
   schema:{tags:['Patient profile'],headers:z.object({'content-type':z.literal('application/octet-stream')}),response:{200:photoStatus,...errorResponses}}
 },request=>{
   if(!Buffer.isBuffer(request.body))throw new AppError('INVALID_IMAGE',400);
   return service().putPatientPhoto(actor(request),request.body);
 });
 app.delete('/api/v1/me/patient-photo',{
   schema:{tags:['Patient profile'],response:{200:photoStatus,...errorResponses}}
 },request=>service().clearPatientPhoto(actor(request)));
 app.get('/api/v1/psychologist/patients/photo-ids',{
   schema:{tags:['Psychologist'],response:{200:z.array(z.uuid()),...errorResponses}}
 },request=>service().linkedPatientPhotoIds(actor(request)));
 app.get('/api/v1/psychologist/patients/:patientId/photo',{
   schema:{tags:['Psychologist'],params:photoParams,response:{200:photoBytes,...errorResponses}}
 },async(request,reply)=>{
   const photo=await service().readPatientPhoto(actor(request),request.params.patientId);
   return (reply as FastifyReply).type('image/webp')
    .header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').send(photo);
 });
 // Self-only professional avatar. Protected independently of Professional Space plan.
 app.get('/api/v1/me/professional-photo/status',{
   schema:{tags:['Professional profile'],response:{200:photoStatus,...errorResponses}}
 },request=>service().professionalPhotoStatus(actor(request)));
 app.get('/api/v1/me/professional-photo',{
   schema:{tags:['Professional profile'],response:{200:photoBytes,...errorResponses}}
 },async(request,reply)=>{
   const photo=await service().readProfessionalPhoto(actor(request));
   return (reply as FastifyReply).type('image/webp')
     .header('Cache-Control','private, no-store')
     .header('X-Content-Type-Options','nosniff').send(photo);
 });
 app.post('/api/v1/me/professional-photo',{
   bodyLimit:5242880,config:{rateLimit:{max:8,timeWindow:'1 hour'}},
   schema:{tags:['Professional profile'],headers:z.object({'content-type':z.literal('application/octet-stream')}),response:{200:photoStatus,...errorResponses}}
 },request=>{
   if(!Buffer.isBuffer(request.body))throw new AppError('INVALID_IMAGE',400);
   return service().putProfessionalPhoto(actor(request),request.body);
 });
 app.delete('/api/v1/me/professional-photo',{
   schema:{tags:['Professional profile'],response:{200:photoStatus,...errorResponses}}
 },request=>service().clearProfessionalPhoto(actor(request)));
 app.post('/api/v1/me/email-change/request',{config:{rateLimit:{max:3,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Reauthenticate and confirm a new mailbox; generic acceptance without account enumeration',body:z.strictObject({currentPassword:password,newEmail:emailSchema}),response:{202:z.strictObject({status:z.literal('accepted')}),...errorResponses}}},async(r,reply)=>{await service().requestEmail(actor(r),r.body.currentPassword,r.body.newEmail);return reply.code(202).send({status:'accepted'});});
 app.post('/api/v1/me/email-change/confirm',{config:{rateLimit:{max:5,timeWindow:'15 minutes'}},schema:{tags:['Account privacy'],summary:'Confirm new address and revoke every session; log in again with the new address',body:z.strictObject({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().confirmEmail(actor(r),r.body.token);return reply.code(204).send(null);});
 app.post('/api/v1/me/data-export',{config:{rateLimit:{max:2,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Portable JSON of the holder own data (PATIENT or PSYCHOLOGIST; ADMIN denied). Patient export includes retained content and photo/audio metadata; psychologist export excludes all patient data. No media bytes, private storage keys, tokens or credentials',body:z.strictObject({currentPassword:password}),response:{200:z.record(z.string(),z.unknown()),413:errorSchema,...errorResponses}}},async(r,reply)=>{const data=await service().exportData(actor(r),r.body.currentPassword);return reply.header('Cache-Control','private, no-store').header('Content-Disposition','attachment; filename="acolira-meus-dados.json"').send(data);});
 app.post('/api/v1/me/close-account',{config:{rateLimit:{max:3,timeWindow:'1 hour'}},schema:{tags:['Account privacy'],summary:'Deactivate access, revoke sessions and relationships; retain data until retention policy is defined. Does not cancel paid billing.',body:z.strictObject({currentPassword:password,confirmDeactivation:z.literal(true),acknowledgeDataRetention:z.literal(true)}),response:{200:z.strictObject({status:z.literal('DEACTIVATED'),dataDisposition:z.literal('RETAINED_PENDING_POLICY')}),...errorResponses}}},r=>service().close(actor(r),r.body.currentPassword));
}
