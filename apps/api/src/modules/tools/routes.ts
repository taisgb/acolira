import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {ZodTypeProvider} from 'fastify-type-provider-zod';
import {z} from 'zod';
import {AppError} from '../../shared/errors.js';
import {errorResponses} from '../auth/contracts.js';
import {idParams,patientParams,pageQuery} from '../care/contracts.js';
import {assignmentCreate,assignmentPatch,assignmentView,catalogView,sessionCreate,sessionPatch,sessionComplete,sessionView,feedbackInput} from './contracts.js';
import type {ToolService} from './service.js';
const actor=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
const key=z.object({'idempotency-key':z.uuid()});
export function toolRoutes(instance:FastifyInstance,tools:ToolService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!tools)throw new AppError('TOOLS_UNAVAILABLE',503);return tools;};
 const tags=['Tools'];
 const artifactView=z.strictObject({id:z.uuid(),status:z.enum(['ACTIVE','ARCHIVED']),versionId:z.uuid(),version:z.number().int().positive(),session:sessionView});
 app.get('/api/v1/me/tool-artifacts',{schema:{tags,querystring:pageQuery,response:{200:z.array(artifactView),...errorResponses}}},r=>service().artifacts(actor(r),actor(r).userId,r.query.limit,r.query.offset));
 app.get('/api/v1/psychologist/patients/:patientId/tool-artifacts',{schema:{tags,params:patientParams,querystring:pageQuery,response:{200:z.array(artifactView),...errorResponses}}},r=>service().artifacts(actor(r),r.params.patientId,r.query.limit,r.query.offset));
 app.post('/api/v1/tool-artifacts/:id/archive',{schema:{tags,params:idParams,response:{200:z.strictObject({id:z.uuid(),status:z.literal('ARCHIVED')}),...errorResponses}}},r=>service().archiveArtifact(actor(r),r.params.id));
 for(const [path,therapeutic] of [['/api/v1/tools/self-guided',false],['/api/v1/therapeutic-tools',true]] as const){
  app.get(path,{schema:{tags,response:{200:z.array(catalogView),...errorResponses}}},r=>service().catalog(actor(r),therapeutic));
  app.get(path+'/:id',{schema:{tags,params:idParams,response:{200:catalogView,...errorResponses}}},async r=>(await service().catalog(actor(r),therapeutic,r.params.id))[0]!);
 }
 app.post('/api/v1/psychologist/patients/:patientId/tool-assignments',{config:{rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags,params:patientParams,headers:key,body:assignmentCreate,response:{201:assignmentView,...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().assign(actor(r),r.params.patientId,r.body,r.headers['idempotency-key'])));
 app.get('/api/v1/psychologist/patients/:patientId/tool-assignments',{schema:{tags,params:patientParams,querystring:pageQuery,response:{200:z.array(assignmentView),...errorResponses}}},r=>service().assignments(actor(r),r.params.patientId,r.query.limit,r.query.offset));
 app.get('/api/v1/me/tool-assignments',{schema:{tags,querystring:pageQuery,response:{200:z.array(assignmentView),...errorResponses}}},r=>service().assignments(actor(r),actor(r).userId,r.query.limit,r.query.offset));
 app.patch('/api/v1/tool-assignments/:id',{schema:{tags,params:idParams,body:assignmentPatch,response:{200:assignmentView,...errorResponses}}},r=>service().updateAssignment(actor(r),r.params.id,r.body));
 app.post('/api/v1/tool-sessions',{config:{rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags,headers:key,body:sessionCreate,response:{201:sessionView,...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().start(actor(r),r.body,r.headers['idempotency-key'])));
 app.get('/api/v1/tool-sessions/:id',{schema:{tags,params:idParams,response:{200:sessionView,...errorResponses}}},r=>service().get(actor(r),r.params.id));
 app.patch('/api/v1/tool-sessions/:id',{schema:{tags,params:idParams,headers:key,body:sessionPatch,response:{200:sessionView,...errorResponses}}},r=>service().save(actor(r),r.params.id,r.body,r.headers['idempotency-key']));
 app.post('/api/v1/tool-sessions/:id/complete',{schema:{tags,params:idParams,headers:key,body:sessionComplete,response:{200:sessionView,...errorResponses}}},r=>service().save(actor(r),r.params.id,r.body,r.headers['idempotency-key'],true));
 const sessionList=z.array(z.strictObject({id:z.uuid(),toolVersionId:z.uuid(),toolName:z.string(),toolCode:z.string(),toolVersion:z.string(),status:z.enum(['IN_PROGRESS','COMPLETED','ABANDONED']),startedAt:z.iso.datetime(),assignmentId:z.uuid().nullable(),completedAt:z.iso.datetime().nullable(),hasSavedContent:z.boolean()}));
 app.get('/api/v1/me/tool-sessions',{schema:{tags,querystring:pageQuery,response:{200:sessionList,...errorResponses}}},r=>service().list(actor(r),actor(r).userId,r.query.limit,r.query.offset));
 app.get('/api/v1/psychologist/patients/:patientId/tool-sessions',{schema:{tags,params:patientParams,querystring:pageQuery,response:{200:sessionList,...errorResponses}}},r=>service().list(actor(r),r.params.patientId,r.query.limit,r.query.offset));
 app.put('/api/v1/tool-sessions/:id/feedback',{schema:{tags,params:idParams,body:feedbackInput,response:{200:z.strictObject({id:z.uuid(),rating:feedbackInput.shape.rating}),...errorResponses}}},r=>service().feedback(actor(r),r.params.id,r.body));
}
