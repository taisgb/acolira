import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../shared/errors.js';
import { errorResponses } from '../auth/contracts.js';
import { feedbackCreatedSchema,feedbackSubmissionSchema } from './contracts.js';
import type { FeedbackService } from './service.js';

const actor=(request:FastifyRequest)=>{if(!request.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return request.identity;};

export function feedbackRoutes(instance:FastifyInstance,feedback:FeedbackService|undefined) {
 const app=instance.withTypeProvider<ZodTypeProvider>();
 const service=()=>{if(!feedback)throw new AppError('FEEDBACK_UNAVAILABLE',503);return feedback;};
 app.post('/api/v1/feedback',{
  config:{rateLimit:{max:10,timeWindow:'15 minutes'}},
  schema:{
   tags:['Product feedback'],
   summary:'Submit product/beta feedback. Do not include clinical or patient information.',
   body:feedbackSubmissionSchema,
   response:{201:feedbackCreatedSchema,...errorResponses},
  },
 },async(request,reply)=>reply.code(201).send(await service().submit(actor(request),request.body)));
}
