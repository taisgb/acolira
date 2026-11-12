import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { errorResponses } from '../auth/contracts.js';
import { accepted, tokenBody } from '../care/contracts.js';
import type { EmailVerificationService } from '../users/verification.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
import { timeZoneRoutes, type UserTimeZoneService } from './time-zone.js';
export function usersRoutes(instance: FastifyInstance, service: () => { verification: EmailVerificationService; timeZones: UserTimeZoneService }): void {
  timeZoneRoutes(instance, service);
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const noContent={204:z.null(),...errorResponses};
app.post('/api/v1/auth/email-verification/request',{config:{rateLimit:{max:3,timeWindow:'15 minutes'}},schema:{tags:['Email verification'],summary:'Queue a verification link for the authenticated account email',response:{202:accepted,...errorResponses}}},async(req,reply)=>{await service().verification.request(identity(req));return reply.code(202).send({status:'accepted'});});
  app.post('/api/v1/auth/email-verification/confirm',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Email verification'],summary:'Confirm mailbox ownership with an expiring single-use token',body:tokenBody,response:noContent}},async(req,reply)=>{await service().verification.confirm(identity(req),req.body.token);return reply.code(204).send(null);});
}
