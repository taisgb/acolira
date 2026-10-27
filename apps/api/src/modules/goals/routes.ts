import { z } from 'zod';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { errorResponses } from '../auth/contracts.js';
import { patientParams } from '../care/contracts.js';
import { AppError } from '../../shared/errors.js';
import { goalUpdate,goalInput,goalMeasurementObservation,goalCheckin,goalStatus,goalParams,goalView } from './contracts.js';
import type { GoalService } from './service.js';
export function goalRoutes(instance:FastifyInstance,goals:GoalService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();
 const actor=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
 const service=()=>{if(!goals)throw new AppError('ANALYTICS_UNAVAILABLE',503);return goals;};
 const config={rateLimit:{max:20,timeWindow:'1 minute'}};
 app.get('/api/v1/care-goals',{config,schema:{tags:['Shared goals'],response:{200:z.array(goalView),...errorResponses}}},r=>service().list(actor(r)));
 app.get('/api/v1/psychologist/patients/:patientId/goals',{config,schema:{tags:['Shared goals'],params:patientParams,response:{200:z.array(goalView),...errorResponses}}},r=>service().list(actor(r),r.params.patientId));
 app.post('/api/v1/psychologist/patients/:patientId/goals',{config,schema:{tags:['Shared goals'],params:patientParams,body:goalInput,response:{201:z.strictObject({id:z.uuid()}),...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().create(actor(r),r.params.patientId,r.body)));
 app.patch('/api/v1/psychologist/patients/:patientId/goals/:goalId',{config,schema:{tags:['Shared goals'],params:patientParams.extend({goalId:z.uuid()}),body:goalUpdate,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().update(actor(r),r.params.patientId,r.params.goalId,r.body);return reply.code(204).send(null);});
 app.patch('/api/v1/care-goals/:goalId',{config,schema:{tags:['Shared goals'],params:goalParams,body:goalStatus,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().status(actor(r),r.params.goalId,r.body);return reply.code(204).send(null);});
 app.post('/api/v1/care-goals/:goalId/check-ins',{config,schema:{tags:['Shared goals'],params:goalParams,body:goalCheckin,response:{201:z.strictObject({id:z.uuid()}),...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().checkin(actor(r),r.params.goalId,r.body)));
 app.post('/api/v1/care-goals/:goalId/observations',{config,schema:{tags:['Shared goals'],params:goalParams,body:goalMeasurementObservation,response:{201:z.strictObject({id:z.uuid()}),...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().observe(actor(r),r.params.goalId,r.body)));
}
