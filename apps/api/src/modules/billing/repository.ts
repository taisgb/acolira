import type pg from 'pg';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { Notification,ProviderPayment,ProviderSubscription } from '../../infrastructure/payments/provider.js';
export const recoveryStatusSchema=z.strictObject({status:z.enum(['PENDING','DONE','CANCELED','REVIEW']),attempts:z.number().int(),nextAttemptAt:z.iso.datetime({offset:true}).nullable(),expiresAt:z.iso.datetime({offset:true}),lastCode:z.enum(['RECONCILIATION_REQUIRED','PROVIDER_UNAVAILABLE','INTERNAL_RETRY','EXHAUSTED','EXPIRED','ACCOUNT_INACTIVE']).nullable()}).nullable();
export const checkoutSchema=z.object({id:z.uuid(),psychologist_id:z.uuid(),price_id:z.uuid(),plan_id:z.uuid(),amount:z.number().int().positive(),currency:z.literal('BRL'),billing_cycle:z.enum(['MONTHLY','ANNUAL']),
  replaces_checkout_id:z.uuid().nullable(),pending_change:z.object({key:z.uuid(),priceId:z.uuid(),planId:z.uuid(),amount:z.number().int(),currency:z.literal('BRL'),billingCycle:z.enum(['MONTHLY','ANNUAL']),effectiveAt:z.string()}).nullable(),
  status:z.enum(['CREATING','READY','UNCERTAIN','CANCELED']),provider_subscription_id:z.string().nullable(),checkout_url:z.string().nullable().optional(),fresh:z.boolean().optional()});
export type Checkout=z.infer<typeof checkoutSchema>;
export class BillingRepository {
  constructor(private readonly pool:pg.Pool) {}
  async recoveryStatus(identity:Identity,id:string) {return withIdentity(this.pool,identity,async c=>recoveryStatusSchema.parse((await c.query('SELECT billing_api.own_checkout_recovery($1) AS result',[id])).rows[0].result));}
  async byKey(identity:Identity,key:string):Promise<Checkout|null> {const value=await withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.checkout_by_key($1) AS result',[key])).rows[0].result);return value?checkoutSchema.parse(value):null;}
  async recover(identity:Identity,id:string,subscription:ProviderSubscription,url:string|null):Promise<Checkout|null> {
    const value=await withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.recover_checkout($1,$2,$3,$4,$5,$6,$7,$8) AS result',[id,subscription.id,subscription.status,subscription.updatedAt,subscription.amount,subscription.currency,subscription.billingCycle,url])).rows[0].result);
    return value?checkoutSchema.parse(value):null;
  }
  async catalog(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query(`SELECT p.id,p.code,p.name,p.patient_limit,
    COALESCE((SELECT jsonb_object_agg(f.feature,f.enabled) FROM app.plan_features f WHERE f.plan_id=p.id),'{}') AS features,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'billingCycle',r.billing_cycle,'amount',r.amount,'currency',r.currency) ORDER BY r.billing_cycle) FROM app.plan_prices r WHERE r.plan_id=p.id AND r.active),'[]') AS prices
    FROM app.plans p WHERE p.active AND p.kind='PAID' ORDER BY p.code`)).rows);}
  async subscription(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query(`SELECT s.id,p.code AS plan_code,p.name AS plan_name,
    CASE WHEN s.status='TRIALING' AND s.trial_ends_at<=now() THEN 'EXPIRED' WHEN s.status='ACTIVE' AND s.current_period_end<=now() THEN 'PAST_DUE' ELSE s.status END AS status,
    s.trial_ends_at,s.current_period_start,s.current_period_end,s.billing_cycle,s.amount,s.currency,s.current_checkout_id
    FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=$1`,[identity.userId])).rows[0]);}
  async reserve(identity:Identity,id:string,key:string,price:string):Promise<unknown> {return withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.reserve_checkout($1,$2,$3) AS result',[id,key,price])).rows[0].result);}
  async finish(identity:Identity,id:string,providerId:string|null,url:string|null) {await withIdentity(this.pool,identity,c=>c.query('SELECT billing_api.finish_checkout($1,$2,$3)',[id,providerId,url]));}
  async schedule(identity:Identity,price:string,key:string):Promise<unknown> {return withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.schedule_change($1,$2) AS result',[price,key])).rows[0].result);}
  async own(identity:Identity,id:string):Promise<Checkout|null> {const value=await withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.own_checkout($1) AS result',[id])).rows[0].result);return value?checkoutSchema.parse(value):null;}
  async reference(id:string):Promise<Checkout|null> {const value=(await this.pool.query('SELECT billing_api.checkout_reference($1) AS result',[id])).rows[0].result;return value?checkoutSchema.parse(value):null;}
  async cancel(identity:Identity,id:string) {return withIdentity(this.pool,identity,async c=>(await c.query('SELECT billing_api.cancel_checkout($1) AS result',[id])).rows[0].result as boolean);}
  async email(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query<{email:string}>('SELECT email FROM app.users WHERE id=$1',[identity.userId])).rows[0]?.email);}
  async events(identity:Identity,limit:number,offset:number) {return withIdentity(this.pool,identity,async c=>(await c.query(`SELECT status,amount,currency,period_start,period_end,created_at FROM app.billing_events
    WHERE psychologist_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,[identity.userId,limit,offset])).rows);}
  async slug(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query<{slug:string;status:'ACTIVE'|'SUSPENDED'}>('SELECT slug,status FROM app.professional_slugs WHERE psychologist_id=$1',[identity.userId])).rows[0]??null);}
  async setSlug(identity:Identity,slug:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{result:boolean}>('SELECT billing_api.set_slug($1) AS result',[slug])).rows[0]!.result);}
  async apply(event:Notification,checkout:Checkout,subscription:ProviderSubscription,payment:ProviderPayment|null) {
    return (await this.pool.query('SELECT billing_api.apply_event($1,$2,$3,$4,$5,$6,$7,$8) AS result',
      [event.eventId,event.payloadHash,checkout.id,subscription.id,subscription.status,subscription.updatedAt,payment,subscription.customerId])).rows[0].result as boolean;
  }
}
