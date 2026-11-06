import { catalogEtag, matchesEtag } from '../emotions/cache.js';
import { disabledPsychoeducation, psychoeducationEnabled, psychoeducationForActive } from '../emotions/psychoeducation.js';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { authorize } from '../../security/policies.js';
import { errorResponses } from '../auth/contracts.js';
import { emotionView, historicalEmotionView, psychoeducationResponse } from '../care/contracts.js';
import type { CareRepository } from '../care/repository.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
export function emotionsRoutes(instance: FastifyInstance, service: () => { repository: CareRepository }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
app.get('/api/v1/emotions',{schema:{tags:['Emotions'],summary:'Official active taxonomy; authenticated private cache with mandatory revalidation',response:{200:z.array(emotionView),304:z.null().optional(),...errorResponses}}},async(req,reply)=>{
    const actor=identity(req);authorize('emotions.read',actor);const catalog=await service().repository.emotions(actor),etag=catalogEtag(catalog);
    reply.header('ETag',etag).header('Cache-Control','private, no-cache').header('Vary','Authorization, Origin');
    if(matchesEtag(req.headers['if-none-match'],etag))return reply.code(304).send(undefined);
    return catalog;
  });
  app.get('/api/v1/emotions/history',{schema:{tags:['Emotions'],summary:'Authenticated catalog metadata including retired identities; never use for new choices',response:{200:z.array(historicalEmotionView),...errorResponses}}},async(req,reply)=>{
    const actor=identity(req);authorize('emotions.read',actor);
    reply.header('Cache-Control','private, no-store').header('Vary','Authorization, Origin');
    return service().repository.historicalEmotions(actor);
  });
  app.get('/api/v1/emotions/psychoeducation',{
    config:{rateLimit:{max:60,timeWindow:'1 minute'}},
    schema:{tags:['Emotions'],summary:'Patient-only informational explanations of active emotions',
      response:{200:psychoeducationResponse,...errorResponses}},
  },async(req,reply)=>{
    reply.header('Cache-Control','private, no-store').header('Vary','Authorization, Origin');
    const actor=identity(req);
    authorize('records.own',actor); // only PATIENT, not psychologist or administrator
    if(!psychoeducationEnabled())return disabledPsychoeducation();
    // Database visibility is authoritative: retired variants are not selectable or explained here.
    const active=await service().repository.emotions(actor);
    return psychoeducationForActive(active);
  });
}
