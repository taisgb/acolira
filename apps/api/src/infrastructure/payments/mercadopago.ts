import { createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { BillingConfig } from '../../modules/billing/config.js';
import { AppError } from '../../shared/errors.js';
import type { CheckoutTerms,WebhookInput,Notification,PaymentProvider,ProviderPayment,ProviderSubscription } from './provider.js';
const identifier=z.union([z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)]).transform(String);
const date=z.iso.datetime({offset:true});
const money=z.union([z.number(),z.string().regex(/^\d+(\.\d{1,2})?$/)]).transform(Number).refine(v=>Number.isFinite(v)&&v>=0&&Number.isSafeInteger(Math.round(v*100))&&Math.abs(v*100-Math.round(v*100))<0.00001).transform(v=>Math.round(v*100));
const subscription=z.object({id:identifier,external_reference:z.uuid(),status:z.enum(['pending','authorized','paused','cancelled']),last_modified:date,
  collector_id:identifier,payer_id:identifier.nullish(),auto_recurring:z.object({transaction_amount:money,currency_id:z.literal('BRL'),frequency:z.union([z.literal(1),z.literal(12)]),frequency_type:z.literal('months')})});
const payment=z.object({id:identifier,external_reference:z.uuid(),collector_id:identifier,status:z.string(),transaction_amount:money,currency_id:z.literal('BRL'),
  transaction_amount_refunded:money.optional(),date_approved:date.nullish(),date_created:date,date_last_updated:date});
const providerError=()=>new AppError('PAYMENT_PROVIDER_UNAVAILABLE',503);
function checkoutUrl(value:string,id:string) {
  const url=new URL(value);
  if(url.protocol!=='https:' || url.hostname!=='www.mercadopago.com.br' || url.port || url.username || url.password || url.pathname!=='/subscriptions/checkout'
    || url.searchParams.getAll('preapproval_id').length!==1 || url.searchParams.get('preapproval_id')!==id)throw providerError();
  return url.toString();
}
export class MercadoPagoPaymentProvider implements PaymentProvider {
  constructor(private readonly config:BillingConfig,private readonly transport:typeof fetch=fetch) {}
  handleWebhook(input:WebhookInput):Notification {return verifyMercadoPagoNotification(input,this.config.MP_WEBHOOK_SECRET);}
  private async call(path:string,method='GET',body?:object):Promise<unknown> {
    try {
      const response=await this.transport(`https://api.mercadopago.com${path}`,{method,redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{authorization:`Bearer ${this.config.MP_ACCESS_TOKEN}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      if(!response.ok)throw providerError();
      // Do not log or persist the provider body; payment APIs may contain financial fields.
      return await response.json();
    } catch {throw providerError();}
  }
  async createCheckout(terms:CheckoutTerms) {
    const data=await this.call('/preapproval','POST',{reason:'Assinatura Acolira',external_reference:terms.id,payer_email:terms.email,
      auto_recurring:{frequency:terms.billingCycle==='ANNUAL'?12:1,frequency_type:'months',transaction_amount:terms.amount/100,currency_id:terms.currency},
      back_url:this.config.BILLING_RETURN_URL,status:'pending'});
    const parsed=z.object({id:identifier,init_point:z.url()}).safeParse(data);if(!parsed.success)throw providerError();
    return {id:parsed.data.id,url:checkoutUrl(parsed.data.init_point,parsed.data.id)};
  }
  async recoverCheckout(reference:string,subscriptionId:string|null,payerEmail:string) {
    z.uuid().parse(reference);
    let id=subscriptionId;
    if(!id) {
      // Search is discovery only. Never infer absence of a charge from an empty result.
      const found=z.object({paging:z.object({total:z.number().int().nonnegative(),offset:z.literal(0)}),results:z.array(z.object({id:identifier,external_reference:z.string().optional()})).max(20)}).safeParse(
        await this.call(`/preapproval/search?payer_email=${encodeURIComponent(z.email().parse(payerEmail))}&limit=20&offset=0`));
      if(!found.success || found.data.paging.total!==found.data.results.length)throw providerError();
      const candidates=found.data.results.filter(s=>s.external_reference===reference);
      if(candidates.length>1)throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);
      if(!candidates[0])return null;
      id=candidates[0].id;
    }
    const raw=await this.call(`/preapproval/${encodeURIComponent(identifier.parse(id))}`);
    const parsed=subscription.extend({init_point:z.url().nullish()}).safeParse(raw);
    if(!parsed.success || parsed.data.id!==id || parsed.data.collector_id!==this.config.MP_COLLECTOR_ID || parsed.data.external_reference!==reference)throw providerError();
    const s=parsed.data;
    const normalized:ProviderSubscription={id:s.id,reference:s.external_reference,status:s.status,updatedAt:s.last_modified,amount:s.auto_recurring.transaction_amount,currency:s.auto_recurring.currency_id,billingCycle:s.auto_recurring.frequency===12?'ANNUAL':'MONTHLY',customerId:s.payer_id??null};
    const url=s.status==='pending' && s.init_point?checkoutUrl(s.init_point,s.id):null;
    if(s.status==='pending' && !url)throw providerError();
    return {subscription:normalized,url};
  }
  async createCustomer(email:string) {
    const found=z.object({results:z.array(z.object({id:identifier}))}).safeParse(await this.call(`/v1/customers/search?email=${encodeURIComponent(z.email().parse(email))}`));
    if(!found.success)throw providerError();if(found.data.results[0])return found.data.results[0];
    const created=z.object({id:identifier}).safeParse(await this.call('/v1/customers','POST',{email}));if(!created.success)throw providerError();return created.data;
  }
  async changePlan(id:string,terms:{amount:number;currency:'BRL';billingCycle:'MONTHLY'|'ANNUAL';effectiveAt:string}) {
    const current=await this.getSubscription(id);
    if(current.billingCycle!==terms.billingCycle)throw new AppError('BILLING_CYCLE_CHANGE_REQUIRES_NEW_CHECKOUT',409);
    // Mercado Pago update permits amount/currency, not a new frequency or schedule.
    await this.call(`/preapproval/${encodeURIComponent(identifier.parse(id))}`,'PUT',{auto_recurring:{transaction_amount:terms.amount/100,currency_id:terms.currency}});
  }
  async getSubscription(id:string):Promise<ProviderSubscription> {
    const parsed=subscription.safeParse(await this.call(`/preapproval/${encodeURIComponent(identifier.parse(id))}`));
    if(!parsed.success || parsed.data.collector_id!==this.config.MP_COLLECTOR_ID || parsed.data.id!==id)throw providerError();
    const s=parsed.data;return {id:s.id,reference:s.external_reference,status:s.status,updatedAt:s.last_modified,amount:s.auto_recurring.transaction_amount,
      currency:s.auto_recurring.currency_id,billingCycle:s.auto_recurring.frequency===12?'ANNUAL':'MONTHLY',customerId:s.payer_id??null};
  }
  async cancelSubscription(id:string) {await this.call(`/preapproval/${encodeURIComponent(identifier.parse(id))}`,'PUT',{status:'cancelled'});if((await this.getSubscription(id)).status!=='cancelled')throw providerError();}
  async getPayment(id:string):Promise<ProviderPayment> {
    const parsed=payment.safeParse(await this.call(`/v1/payments/${encodeURIComponent(identifier.parse(id))}`));
    if(!parsed.success || parsed.data.collector_id!==this.config.MP_COLLECTOR_ID || parsed.data.id!==id)throw providerError();
    const p=parsed.data;return {id:p.id,reference:p.external_reference,status:['refunded','charged_back'].includes(p.status)||(p.transaction_amount_refunded??0)>0?'REVERSED':p.status==='approved'?'APPROVED':'REJECTED',
      amount:p.transaction_amount,currency:p.currency_id,periodStart:p.date_approved??p.date_created,updatedAt:p.date_last_updated};
  }
  async getInvoice(id:string) {
    const parsed=z.object({id:identifier,preapproval_id:identifier,payment:z.object({id:identifier}).nullish()}).safeParse(await this.call(`/authorized_payments/${encodeURIComponent(identifier.parse(id))}`));
    if(!parsed.success || parsed.data.id!==id)throw providerError();return {subscriptionId:parsed.data.preapproval_id,paymentId:parsed.data.payment?.id??null};
  }
}
export function verifyMercadoPagoNotification(input:{signature:string|undefined;requestId:string|undefined;resourceId:string;topic:string;body:unknown},secret:string,now=Date.now()):Notification {
  const invalid=()=>new AppError('INVALID_WEBHOOK',401);
  if(secret.length<32 || !input.signature || !input.requestId || !/^[a-zA-Z0-9_-]{1,100}$/.test(input.requestId) || !/^[a-zA-Z0-9_-]{1,100}$/.test(input.resourceId))throw invalid();
  const match=/^ts=(\d{10}|\d{13}),v1=([a-f0-9]{64})$/.exec(input.signature);if(!match)throw invalid();
  const timestamp=Number(match[1])*(match[1]!.length===10?1000:1);
  if(Math.abs(now-timestamp)>300000)throw invalid();
  const topic=z.enum(['subscription_preapproval','subscription_authorized_payment','payment']).safeParse(input.topic);
  const body=z.object({type:z.string(),data:z.object({id:identifier})}).safeParse(input.body);
  if(!topic.success || !body.success || body.data.type!==topic.data || body.data.data.id.toLowerCase()!==input.resourceId.toLowerCase())throw invalid();
  const manifest=`id:${input.resourceId.toLowerCase()};request-id:${input.requestId};ts:${match[1]};`;
  const expected=createHmac('sha256',secret).update(manifest).digest();
  if(!timingSafeEqual(expected,Buffer.from(match[2]!,'hex')))throw invalid();
  // The provider does not sign the entire JSON body. Only persist a hash of the signed manifest.
  const hash=createHash('sha256').update(manifest).digest('hex');
  return {topic:topic.data==='subscription_preapproval'?'subscription':topic.data==='subscription_authorized_payment'?'invoice':'payment',resourceId:input.resourceId.toLowerCase(),eventId:hash,payloadHash:hash};
}
