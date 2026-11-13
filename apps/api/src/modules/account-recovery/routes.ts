import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../auth/contracts.js';
import { AppError } from '../../shared/errors.js';
import { accountRecoveryConfirm,accountRecoveryRequest,type AccountRecoveryService } from './service.js';
export function accountRecoveryRoutes(instance:FastifyInstance,recovery:AccountRecoveryService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!recovery)throw new AppError('RECOVERY_UNAVAILABLE',503);return recovery;};
 app.post('/api/v1/account-recovery/request',{config:{public:true,rateLimit:{max:10,timeWindow:'15 minutes'}},schema:{tags:['Account recovery'],security:[],summary:'Uniform acceptance for any address; a single-use 30-minute link is queued only for an account closed by its owner within the last 30 days',body:accountRecoveryRequest,response:{202:z.strictObject({status:z.literal('accepted')}),...errorResponses}}},async(r,reply)=>{await service().request(r.body);return reply.header('Cache-Control','no-store').code(202).send({status:'accepted'});});
 app.post('/api/v1/account-recovery/confirm',{config:{public:true,rateLimit:{max:10,timeWindow:'15 minutes'}},schema:{tags:['Account recovery'],security:[],summary:'Reactivate a voluntarily closed account with the link token plus the current password OR a new password. Does not create a session and restores no links, consents or invitations',body:accountRecoveryConfirm,response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().confirm(r.body);return reply.header('Cache-Control','no-store').code(204).send(null);});
}
