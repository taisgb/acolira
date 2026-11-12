import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { errorResponses } from '../auth/contracts.js';
import { patientParams } from '../care/contracts.js';
import { AppError } from '../../shared/errors.js';
import { basicView,advancedView,overviewView,analyticsQuery } from './contracts.js';
import type { AnalyticsService } from './service.js';
const identity=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
export function analyticsRoutes(instance:FastifyInstance,analytics:AnalyticsService|undefined){
 const app=instance.withTypeProvider<ZodTypeProvider>();const service=()=>{if(!analytics)throw new AppError('ANALYTICS_UNAVAILABLE',503);return analytics;};
 app.get('/api/v1/psychologist/patients/:patientId/analytics/overview',{config:{rateLimit:{max:30,timeWindow:'1 minute'}},schema:{tags:['Descriptive analytics'],summary:'Basic overview for every active plan; only authorized records; patient-local date range [from,to)',params:patientParams,querystring:analyticsQuery,response:{200:overviewView,...errorResponses}}},async r=>overviewView.parse(await service().get(identity(r),r.params.patientId,r.query,false,true)));
 app.get('/api/v1/psychologist/patients/:patientId/analytics/summary',{config:{rateLimit:{max:30,timeWindow:'1 minute'}},schema:{tags:['Descriptive analytics'],summary:'Authorized records only; patient-local date range [from,to), 1–366 days, no clinical inference',params:patientParams,querystring:analyticsQuery,response:{200:basicView,...errorResponses}}},async r=>basicView.parse(await service().get(identity(r),r.params.patientId,r.query,false)));
 app.get('/api/v1/psychologist/patients/:patientId/analytics/advanced',{config:{rateLimit:{max:20,timeWindow:'1 minute'}},schema:{tags:['Descriptive analytics'],summary:'Requires ADVANCED_ANALYTICS and ADVANCED_REPORTS; compare equal adjacent patient-local periods without diagnostic classification',params:patientParams,querystring:analyticsQuery,response:{200:advancedView,...errorResponses}}},async r=>advancedView.parse(await service().get(identity(r),r.params.patientId,r.query,true)));
}
