import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { errorResponses } from '../auth/contracts.js';
import { consentView, historyScope, idParams, pageQuery, patientView, relationshipView } from '../care/contracts.js';
import type { RelationshipService } from '../relationships/service.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
export function relationshipsRoutes(instance: FastifyInstance, service: () => { relationships: RelationshipService }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const noContent={204:z.null(),...errorResponses};
app.get('/api/v1/relationships',{schema:{tags:['Relationships'],querystring:pageQuery,response:{200:z.array(relationshipView),...errorResponses}}},async req=>service().relationships.list(identity(req),req.query));
  app.get('/api/v1/relationships/:id',{schema:{tags:['Relationships'],params:idParams,response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.get(identity(req),req.params.id));
  app.post('/api/v1/relationships/:id/end',{schema:{tags:['Relationships'],summary:'End or revoke the relationship without deleting the patient or their records',params:idParams,response:noContent}},async(req,reply)=>{await service().relationships.end(identity(req),req.params.id);return reply.code(204).send(null);});
  app.put('/api/v1/relationships/:id/history-consent',{schema:{tags:['Consents'],summary:'Patient sets the explicit historical access boundary relative to the relationship start',params:idParams,body:z.strictObject({scope:historyScope}),response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.setConsent(identity(req),req.params.id,req.body.scope));
  app.delete('/api/v1/relationships/:id/history-consent',{schema:{tags:['Consents'],summary:'Revoke historical access; restore the original relationship start boundary',params:idParams,response:{200:relationshipView,...errorResponses}}},async req=>service().relationships.setConsent(identity(req),req.params.id,'NONE'));
  app.get('/api/v1/consents',{schema:{tags:['Consents'],querystring:pageQuery,response:{200:z.array(consentView),...errorResponses}}},async req=>service().relationships.consents(identity(req),req.query));
  app.get('/api/v1/psychologist/patients',{schema:{tags:['Psychologist'],querystring:pageQuery,response:{200:z.array(patientView),...errorResponses}}},async req=>service().relationships.patients(identity(req),req.query));
}
