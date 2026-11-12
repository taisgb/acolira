import { deleteQuery } from '../../shared/sync.js';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { errorResponses } from '../auth/contracts.js';
import { idParams, pageQuery, ownRecordHistoryQuery, patientParams, recordCreate, recordUpdate, recordView, sharedRecordParams } from '../care/contracts.js';
import type { EmotionalRecordService } from '../emotional-records/service.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
export function emotionalRecordsRoutes(instance: FastifyInstance, service: () => { records: EmotionalRecordService }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const noContent={204:z.null(),...errorResponses};
const professionalRecordTimelineQuery = pageQuery.extend({
    from: z.iso.datetime({offset:true}).optional(),
    emotionId: z.uuid().optional(),
  });
  app.get('/api/v1/psychologist/patients/:patientId/emotional-records',{
    schema:{tags:['Psychologist'],params:patientParams,querystring:professionalRecordTimelineQuery,
      response:{200:z.array(recordView),...errorResponses}},
  },async req=>service().records.shared(identity(req),req.params.patientId,{
      limit: req.query.limit,
      offset: req.query.offset,
      ...(req.query.from !== undefined ? { from: req.query.from } : {}),
      ...(req.query.emotionId !== undefined ? { emotionId: req.query.emotionId } : {}),
    }));
  app.get('/api/v1/psychologist/patients/:patientId/emotional-records/:id',{schema:{tags:['Psychologist'],params:sharedRecordParams,response:{200:recordView,...errorResponses}}},async req=>(await service().records.shared(identity(req),req.params.patientId,{limit:1,offset:0},req.params.id))[0]!);
  app.post('/api/v1/emotional-records',{schema:{tags:['Emotional records'],body:recordCreate,response:{201:recordView,...errorResponses}}},async(req,reply)=>reply.code(201).send(await service().records.create(identity(req),req.body)));
  app.get('/api/v1/emotional-records',{schema:{tags:['Emotional records'],querystring:ownRecordHistoryQuery,response:{200:z.array(recordView),...errorResponses}}},async req=>service().records.list(identity(req),{
    limit:req.query.limit,offset:req.query.offset,
    ...(req.query.from !== undefined ? {from:req.query.from} : {}),
    ...(req.query.emotionId !== undefined ? {emotionId:req.query.emotionId} : {}),
    ...(req.query.contextTag !== undefined ? {contextTag:req.query.contextTag} : {}),
    ...(req.query.intensity !== undefined ? {intensity:req.query.intensity} : {}),
  }));
  app.get('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],params:idParams,response:{200:recordView,...errorResponses}}},async req=>service().records.get(identity(req),req.params.id));
  app.patch('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],summary:'Patient updates own record; owner and occurrence date are immutable',params:idParams,body:recordUpdate,response:{200:recordView,...errorResponses}}},async req=>service().records.update(identity(req),req.params.id,req.body));
  app.delete('/api/v1/emotional-records/:id',{schema:{tags:['Emotional records'],params:idParams,querystring:deleteQuery,response:noContent}},async(req,reply)=>{await service().records.remove(identity(req),req.params.id,req.query);return reply.code(204).send(null);});
}
