import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../auth/contracts.js';
import { AppError } from '../../shared/errors.js';
import { recoveryRequest,recoveryConfirm,type PasswordRecoveryService } from './service.js';
export function recoveryRoutes(instance:FastifyInstance,recovery:PasswordRecoveryService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!recovery)throw new AppError('RECOVERY_UNAVAILABLE',503);return recovery;};
 for(const admin of [false,true]){
 const base=admin?'/api/v1/admin/auth/password-recovery':'/api/v1/auth/password-recovery';
 app.post(base+'/request',{config:{public:true,rateLimit:{max:10,timeWindow:'15 minutes'}},schema:{tags:['Password recovery'],security:[],summary:'Uniform acceptance; delivery is queued without revealing account eligibility',body:recoveryRequest,response:{202:z.strictObject({status:z.literal('accepted')}),...errorResponses}}},async(r,reply)=>{await service().request(r.body,admin);return reply.code(202).send({status:'accepted'});});
 app.post(base+'/confirm',{config:{public:true,rateLimit:{max:10,timeWindow:'15 minutes'}},schema:{tags:['Password recovery'],security:[],summary:'Single-use expiring token; revoke all sessions and require a new login',body:recoveryConfirm,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().confirm(r.body,admin);return reply.code(204).send(null);});
 }
}
