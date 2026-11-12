import type { FastifyInstance,FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { reportQuery } from './contracts.js';
import { patientParams } from '../care/contracts.js';
import { errorResponses } from '../auth/contracts.js';
import type { ReportService } from './service.js';

export function reportRoutes(instance:FastifyInstance,reports:ReportService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();
 app.get('/api/v1/psychologist/patients/:patientId/reports.pdf',{
  config:{rateLimit:{max:10,timeWindow:'1 minute'}},
  schema:{tags:['Reports'],summary:'Descriptive PDF; PDF_REPORTS required; authorized records only; patient-local days, issue date in the psychologist time zone',params:patientParams,querystring:reportQuery,
   response:{200:z.string().meta({format:'binary'}),...errorResponses}},
 },async(request,reply)=>{
  if(!request.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);
  if(!reports)throw new AppError('REPORTS_UNAVAILABLE',503);
  const pdf=await reports.export(request.identity,request.params.patientId,request.query);
  // OpenAPI represents binary as string; Fastify sends the Buffer without JSON serialization.
  return (reply as FastifyReply).type('application/pdf').header('Content-Disposition','attachment; filename="acolira-acompanhamento.pdf"')
   .header('Cache-Control','private, no-store').header('Pragma','no-cache').send(pdf);
 });
}
