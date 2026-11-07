import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { errorResponses } from '../auth/contracts.js';
import { pushDeviceView, registerPushDevice, revokePushDevice } from './contracts.js';
import type { PushDeviceService } from './service.js';

function principal(request:FastifyRequest){if(!request.identity||!request.sessionId)throw new AppError('AUTHENTICATION_REQUIRED',401);return {identity:request.identity,sessionId:request.sessionId};}
export function pushDeviceRoutes(instance:FastifyInstance,devices:PushDeviceService|undefined) {
  const app=instance.withTypeProvider<ZodTypeProvider>();
  const service=()=>{if(!devices)throw new AppError('PUSH_DEVICE_UNAVAILABLE',503);return devices;};
  const patientKind=z.enum(['GOAL','ACTIVITY','INVITATION']);
  app.get('/api/v1/me/patient-push-preferences',{
    schema:{tags:['Push devices'],response:{
      200:z.strictObject({available:z.boolean(),preferences:z.array(z.strictObject({kind:patientKind,enabled:z.boolean()}))}),
      ...errorResponses
    }}
  },async(request,reply)=>{
    const actor=principal(request);
    reply.header('Cache-Control','no-store');
    return service().patientPreferences(actor.identity,actor.sessionId);
  });
  app.put('/api/v1/me/patient-push-preferences',{
    config:{rateLimit:{max:20,timeWindow:'1 minute'}},
    schema:{tags:['Push devices'],body:z.strictObject({kind:patientKind,enabled:z.boolean()}),
      response:{204:z.null(),...errorResponses}}
  },async(request,reply)=>{
    const actor=principal(request);
    await service().updatePatientPreference(actor.identity,actor.sessionId,request.body.kind,request.body.enabled);
    return reply.code(204).send(null);
  });

  app.get('/api/v1/me/push-device',{schema:{tags:['Push devices'],response:{200:z.strictObject({enabled:z.boolean()}),...errorResponses}}},request=>{const p=principal(request);if(p.identity.role==='ADMIN')throw new AppError('ACCESS_DENIED',403);return {enabled:service().deliveryEnabled&&(p.identity.role!=='PSYCHOLOGIST'||service().professionalDeliveryEnabled)};});
  app.put('/api/v1/me/push-device',{config:{rateLimit:{max:10,timeWindow:'5 minutes'}},schema:{tags:['Push devices'],summary:'Register or rotate this authenticated mobile installation; token is encrypted at rest and bound to the live session',body:registerPushDevice,response:{200:pushDeviceView,...errorResponses}}},async request=>{const p=principal(request);return service().register(p.identity,p.sessionId,request.body);});
  app.delete('/api/v1/me/push-device',{schema:{tags:['Push devices'],summary:'Revoke this mobile installation from generic push delivery',body:revokePushDevice,response:{204:z.null(),...errorResponses}}},async(request,reply)=>{const p=principal(request);await service().revoke(p.identity,p.sessionId,request.body.installationId);return reply.code(204).send(null);});
}
