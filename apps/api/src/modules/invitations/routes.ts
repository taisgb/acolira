import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { emailSchema, errorResponses } from '../auth/contracts.js';
import { createdId, idParams, invitationView, invitationQuery, tokenBody } from '../care/contracts.js';
import type { InvitationService } from '../invitations/service.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
export function invitationsRoutes(instance: FastifyInstance, service: () => { invitations: InvitationService }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const noContent={204:z.null(),...errorResponses};
app.post('/api/v1/invitations/resolve',{config:{public:true,rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags:['Invitations'],security:[],body:tokenBody,response:{200:z.strictObject({state:z.string(),type:z.enum(['PATIENT','BETA']).optional(),email:z.email().optional(),hasAccount:z.boolean().optional(),senderName:z.string().nullable().optional(),expiresAt:z.string().optional()}),...errorResponses}}},async(req,reply)=>{reply.header('Cache-Control','no-store');return service().invitations.inspect(req.body.token);});
  app.post('/api/v1/invitations/redeem',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],body:tokenBody,response:{200:createdId,...errorResponses}}},async req=>service().invitations.redeem(identity(req),req.body.token));
  app.post('/api/v1/admin/beta/invitations',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Administration'],body:z.strictObject({email:emailSchema}),response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.createBeta(identity(req),req.body.email)));
  app.post('/api/v1/invitations',{config:{rateLimit:{max:5,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],summary:'Create an invitation and queue its email; token is never returned to the psychologist',body:z.strictObject({email:emailSchema}),response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.create(identity(req),req.body.email)));
  app.get('/api/v1/invitations',{schema:{tags:['Invitations'],querystring:invitationQuery,response:{200:z.array(invitationView),...errorResponses}}},async req=>service().invitations.list(identity(req),req.query));
  app.delete('/api/v1/invitations/:id',{schema:{tags:['Invitations'],params:idParams,response:noContent}},async(req,reply)=>{await service().invitations.cancel(identity(req),req.params.id);return reply.code(204).send(null);});
  app.post('/api/v1/invitations/accept',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],summary:'Patient explicitly accepts; verified email must match the recipient',body:tokenBody,response:{201:createdId,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().invitations.accept(identity(req),req.body.token)));
}
