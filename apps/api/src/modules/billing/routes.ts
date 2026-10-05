import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { errorResponses } from '../auth/contracts.js';
import { pageQuery } from '../care/contracts.js';
import { recoveryStatusSchema } from './repository.js';
import type { BillingService } from './service.js';
const actor=(r:FastifyRequest)=>{if(!r.identity)throw new AppError('AUTHENTICATION_REQUIRED',401);return r.identity;};
const cycle=z.enum(['MONTHLY','ANNUAL']);
const checkoutView=z.strictObject({id:z.uuid(),status:z.enum(['CREATING','READY','UNCERTAIN','CANCELED']),priceId:z.uuid(),amount:z.number().int().positive(),currency:z.literal('BRL'),billingCycle:cycle,url:z.url().nullable()});
const jsonDate=z.preprocess(value=>value instanceof Date?value.toISOString():value,z.iso.datetime());
const slugView=z.strictObject({slug:z.string(),status:z.enum(['ACTIVE','SUSPENDED']),hostname:z.string(),enabled:z.boolean()}).nullable();
export function billingRoutes(instance:FastifyInstance,billing:BillingService|undefined) {
 const app=instance.withTypeProvider<ZodTypeProvider>();
 const service=()=>{if(!billing)throw new AppError('BILLING_UNAVAILABLE',503);return billing;};
 app.get('/api/v1/billing/checkouts/:id/recovery',{schema:{tags:['Billing'],params:z.strictObject({id:z.uuid()}),response:{200:recoveryStatusSchema,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','private, no-store');return service().recoveryStatus(actor(r),r.params.id);});
 app.get('/api/v1/billing/checkouts/by-key/:key',{schema:{tags:['Billing'],params:z.strictObject({key:z.uuid()}),response:{200:checkoutView,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','private, no-store');return service().checkoutStatus(actor(r),r.params.key,true);});
 app.get('/api/v1/billing/checkouts/:id',{schema:{tags:['Billing'],params:z.strictObject({id:z.uuid()}),response:{200:checkoutView,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','private, no-store');return service().checkoutStatus(actor(r),r.params.id);});
 app.post('/api/v1/billing/checkouts/:id/reconcile',{config:{rateLimit:{max:5,timeWindow:'5 minutes'}},schema:{tags:['Billing'],summary:'Recover an existing checkout without creating a charge or activating a plan',params:z.strictObject({id:z.uuid()}),body:z.strictObject({}),response:{200:checkoutView,...errorResponses}}},async(r,reply)=>{reply.header('cache-control','private, no-store');return service().reconcileCheckout(actor(r),r.params.id);});
 app.get('/api/v1/plans',{schema:{tags:['Billing'],response:{200:z.array(z.strictObject({id:z.uuid(),code:z.string(),name:z.string(),patient_limit:z.number().int(),features:z.record(z.string(),z.boolean()),prices:z.array(z.strictObject({id:z.uuid(),billingCycle:cycle,amount:z.number().int(),currency:z.literal('BRL')}))})),...errorResponses}}},r=>service().plans(actor(r)));
 app.get('/api/v1/subscriptions/me',{schema:{tags:['Billing'],response:{200:z.strictObject({id:z.uuid(),current_checkout_id:z.uuid().nullable(),plan_code:z.string(),plan_name:z.string(),status:z.enum(['TRIALING','ACTIVE','PAST_DUE','CANCELED','EXPIRED','SUSPENDED','GUEST','BETA']),trial_ends_at:jsonDate,current_period_start:jsonDate.nullable(),current_period_end:jsonDate.nullable(),billing_cycle:cycle.nullable(),amount:z.number().int(),currency:z.literal('BRL')}),...errorResponses}}},r=>service().subscription(actor(r)));
 app.get('/api/v1/subscriptions/me/entitlements',{schema:{tags:['Billing'],response:{200:z.record(z.string(),z.union([z.boolean(),z.number().int()])),...errorResponses}}},r=>service().features(actor(r)));
 app.get('/api/v1/me/professional-slug',{schema:{tags:['Professional profile'],response:{200:slugView,...errorResponses}}},r=>service().slug(actor(r)));
 app.put('/api/v1/me/professional-slug',{schema:{tags:['Professional profile'],body:z.strictObject({slug:z.string().toLowerCase().regex(/^[a-z][a-z0-9-]{2,39}$/)}),response:{200:slugView,...errorResponses}}},r=>service().setSlug(actor(r),r.body.slug));
 app.post('/api/v1/billing/checkouts',{config:{rateLimit:{max:5,timeWindow:'5 minutes'}},schema:{tags:['Billing'],headers:z.object({'idempotency-key':z.uuid()}),body:z.strictObject({priceId:z.uuid()}),response:{201:z.strictObject({id:z.uuid(),url:z.url(),amount:z.number().int(),currency:z.literal('BRL'),billingCycle:cycle,proration:z.literal(false)}),...errorResponses}}},async(r,reply)=>reply.code(201).send(await service().checkout(actor(r),r.body.priceId,r.headers['idempotency-key'])));
 app.post('/api/v1/billing/checkouts/:id/cancel',{schema:{tags:['Billing'],params:z.strictObject({id:z.uuid()}),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{await service().cancel(actor(r),r.params.id);return reply.code(204).send(null);});
 app.post('/api/v1/subscriptions/me/change-plan',{schema:{tags:['Billing'],summary:'Schedule downgrade at the paid period end, keeping the billing cycle; upgrades use hosted checkout',headers:z.object({'idempotency-key':z.uuid()}),body:z.strictObject({priceId:z.uuid()}),response:{200:z.strictObject({status:z.literal('SCHEDULED'),effectiveAt:z.iso.datetime()}),...errorResponses}}},r=>service().changePlan(actor(r),r.body.priceId,r.headers['idempotency-key']));
 app.get('/api/v1/billing/events',{schema:{tags:['Billing'],querystring:pageQuery,response:{200:z.array(z.strictObject({status:z.enum(['APPROVED','REJECTED','REVERSED']),amount:z.number().int(),currency:z.literal('BRL'),period_start:jsonDate,period_end:jsonDate,created_at:jsonDate})),...errorResponses}}},r=>service().events(actor(r),r.query.limit,r.query.offset));
 app.post('/api/v1/billing/webhooks/mercadopago',{config:{public:true,rateLimit:{max:100,timeWindow:'1 minute'}},schema:{tags:['Webhooks'],security:[],querystring:z.object({'data.id':z.string().max(100),type:z.string().max(100)}),body:z.unknown(),response:{204:z.null(),...errorResponses}}},async(r,reply)=>{
   const signature=r.headers['x-signature'],requestId=r.headers['x-request-id'];
   await service().receiveWebhook({signature:typeof signature==='string'?signature:undefined,requestId:typeof requestId==='string'?requestId:undefined,resourceId:r.query['data.id'],topic:r.query.type,body:r.body});
   return reply.code(204).send(null);
 });
}
