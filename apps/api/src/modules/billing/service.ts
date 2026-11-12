import { ProfessionalSpaceService } from '../professional-space/service.js';
import { v7 } from 'uuid';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { PaymentProvider,WebhookInput,Notification,ProviderPayment,ProviderSubscription } from '../../infrastructure/payments/provider.js';
import { EntitlementService } from '../entitlements/service.js';
import { BillingRepository,checkoutSchema,type Checkout } from './repository.js';
export class BillingService {
  // patient-professional-site-url: site da profissional do vínculo ativo, com verificação no banco.
  async patientProfessionalSiteUrl(identity: Identity) {
    authorize('profile.read', identity);
    if (identity.role !== 'PATIENT') throw new AppError('ACCESS_DENIED', 403);
    return { siteUrl: await this.repository.patientProfessionalSiteUrl(identity) };
  }

  private readonly professionalIdentity: ProfessionalSpaceService;
  constructor(private readonly repository:BillingRepository,private readonly entitlements:EntitlementService,private readonly provider:PaymentProvider|null,rootDomain='acolira.com.br') { this.professionalIdentity = new ProfessionalSpaceService(repository, entitlements, rootDomain); }
  async plans(identity:Identity) {authorize('billing.manage',identity);return this.repository.catalog(identity);}
  async subscription(identity:Identity) {authorize('billing.manage',identity);await this.entitlements.ensure(identity);return this.repository.subscription(identity);}
  async features(identity:Identity) {authorize('billing.manage',identity);return this.entitlements.get(identity);}
  async events(identity:Identity,limit:number,offset:number) {authorize('billing.manage',identity);return this.repository.events(identity,limit,offset);}

  slug(...args: Parameters<ProfessionalSpaceService['slug']>): ReturnType<ProfessionalSpaceService['slug']> { return this.professionalIdentity.slug(...args); }
  slugAvailability(...args: Parameters<ProfessionalSpaceService['slugAvailability']>): ReturnType<ProfessionalSpaceService['slugAvailability']> { return this.professionalIdentity.slugAvailability(...args); }
  professionalSpace(...args: Parameters<ProfessionalSpaceService['professionalSpace']>): ReturnType<ProfessionalSpaceService['professionalSpace']> { return this.professionalIdentity.professionalSpace(...args); }
  setProfessionalSpace(...args: Parameters<ProfessionalSpaceService['setProfessionalSpace']>): ReturnType<ProfessionalSpaceService['setProfessionalSpace']> { return this.professionalIdentity.setProfessionalSpace(...args); }

  setProfessionalLogo(...args: Parameters<ProfessionalSpaceService['setProfessionalLogo']>): ReturnType<ProfessionalSpaceService['setProfessionalLogo']> { return this.professionalIdentity.setProfessionalLogo(...args); }
  clearProfessionalLogo(...args: Parameters<ProfessionalSpaceService['clearProfessionalLogo']>): ReturnType<ProfessionalSpaceService['clearProfessionalLogo']> { return this.professionalIdentity.clearProfessionalLogo(...args); }
  professionalLogo(...args: Parameters<ProfessionalSpaceService['professionalLogo']>): ReturnType<ProfessionalSpaceService['professionalLogo']> { return this.professionalIdentity.professionalLogo(...args); }

  patientProfessionalSpace(...args: Parameters<ProfessionalSpaceService['patientProfessionalSpace']>): ReturnType<ProfessionalSpaceService['patientProfessionalSpace']> { return this.professionalIdentity.patientProfessionalSpace(...args); }
  patientProfessionalSpaceBySlug(...args: Parameters<ProfessionalSpaceService['patientProfessionalSpaceBySlug']>): ReturnType<ProfessionalSpaceService['patientProfessionalSpaceBySlug']> { return this.professionalIdentity.patientProfessionalSpaceBySlug(...args); }
  patientProfessionalLogo(...args: Parameters<ProfessionalSpaceService['patientProfessionalLogo']>): ReturnType<ProfessionalSpaceService['patientProfessionalLogo']> { return this.professionalIdentity.patientProfessionalLogo(...args); }
  publicProfessionalSpace(...args: Parameters<ProfessionalSpaceService['publicProfessionalSpace']>): ReturnType<ProfessionalSpaceService['publicProfessionalSpace']> { return this.professionalIdentity.publicProfessionalSpace(...args); }
  publicProfessionalLogo(...args: Parameters<ProfessionalSpaceService['publicProfessionalLogo']>): ReturnType<ProfessionalSpaceService['publicProfessionalLogo']> { return this.professionalIdentity.publicProfessionalLogo(...args); }
  setSlug(...args: Parameters<ProfessionalSpaceService['setSlug']>): ReturnType<ProfessionalSpaceService['setSlug']> { return this.professionalIdentity.setSlug(...args); }
  clearSlug(...args: Parameters<ProfessionalSpaceService['clearSlug']>): ReturnType<ProfessionalSpaceService['clearSlug']> { return this.professionalIdentity.clearSlug(...args); }
  private enabled() {if(!this.provider)throw new AppError('BILLING_UNAVAILABLE',503);return this.provider;}
  async recoveryStatus(identity:Identity,id:string) {
    authorize('billing.manage',identity);
    if(!await this.repository.own(identity,id))throw new AppError('RESOURCE_NOT_FOUND',404);
    return this.repository.recoveryStatus(identity,id);
  }
  private checkoutView(c:Checkout) {return {id:c.id,status:c.status,priceId:c.price_id,amount:c.amount,currency:c.currency,billingCycle:c.billing_cycle,url:c.status==='READY'?c.checkout_url??null:null};}
  async checkoutStatus(identity:Identity,id:string,byKey=false) {
    authorize('billing.manage',identity);
    const c=await (byKey?this.repository.byKey(identity,id):this.repository.own(identity,id));
    if(!c)throw new AppError('RESOURCE_NOT_FOUND',404);
    return this.checkoutView(c);
  }
  async reconcileCheckout(identity:Identity,id:string) {
    authorize('billing.manage',identity);
    const c=await this.repository.own(identity,id);
    if(!c)throw new AppError('RESOURCE_NOT_FOUND',404);
    if(c.status==='CANCELED')return this.checkoutView(c);
    // This endpoint repairs creation only. Financial and plan-change state uses webhooks.
    if(c.pending_change)throw new AppError('PLAN_CHANGE_RECONCILIATION_REQUIRED',409);
    const provider=this.enabled(),email=await this.repository.email(identity);
    if(!email)throw new AppError('ACCESS_DENIED',403);
    const recovered=await provider.recoverCheckout(c.id,c.provider_subscription_id,email);
    if(!recovered)throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);
    const s=recovered.subscription;
    if(s.reference!==c.id || (c.provider_subscription_id && s.id!==c.provider_subscription_id) || s.amount!==c.amount || s.currency!==c.currency || s.billingCycle!==c.billing_cycle)throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);
    let saved:Checkout|null;
    try {saved=await this.repository.recover(identity,id,s,recovered.url);}
    catch(error) {if(z.object({code:z.enum(['23514','23505','40001'])}).safeParse(error).success)throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);throw error;}
    if(!saved)throw new AppError('RESOURCE_NOT_FOUND',404);
    return this.checkoutView(saved);
  }
  async checkout(identity:Identity,priceId:string,key:string) {
    authorize('billing.manage',identity);const provider=this.enabled();await this.entitlements.ensure(identity);
    const result=await this.repository.reserve(identity,v7(),key,priceId);
    const error=z.object({code:z.string()}).safeParse(result);
    if(error.success)throw new AppError(error.data.code,error.data.code==='ACCESS_DENIED'||error.data.code==='EMAIL_NOT_VERIFIED'?403:409);
    const checkout=checkoutSchema.parse(result);
    const quote={amount:checkout.amount,currency:checkout.currency,billingCycle:checkout.billing_cycle,proration:false as const};
    if(!checkout.fresh) {
      if(checkout.status==='READY' && checkout.checkout_url)return {id:checkout.id,url:checkout.checkout_url,...quote};
      throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);
    }
    try {
      const email=await this.repository.email(identity);if(!email)throw new AppError('ACCESS_DENIED',403);
      const created=await provider.createCheckout({id:checkout.id,email,amount:checkout.amount,currency:checkout.currency,billingCycle:checkout.billing_cycle});
      await this.repository.finish(identity,checkout.id,created.id,created.url);return {id:checkout.id,url:created.url,...quote};
    } catch {
      // No automatic repeat of a POST whose provider outcome may be unknown.
      await this.repository.finish(identity,checkout.id,null,null);
      throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',503);
    }
  }
  async cancel(identity:Identity,id:string) {
    authorize('billing.manage',identity);const provider=this.enabled();const checkout=await this.repository.own(identity,id);
    if(!checkout)throw new AppError('RESOURCE_NOT_FOUND',404);if(checkout.status==='CANCELED')return;
    if(!checkout.provider_subscription_id)throw new AppError('CHECKOUT_RECONCILIATION_REQUIRED',409);
    await provider.cancelSubscription(checkout.provider_subscription_id);
    if(!await this.repository.cancel(identity,id))throw new AppError('RESOURCE_NOT_FOUND',404);
  }
  async changePlan(identity:Identity,priceId:string,key:string) {
    authorize('billing.manage',identity);const provider=this.enabled();
    const raw=await this.repository.schedule(identity,priceId,key);const error=z.object({code:z.string()}).safeParse(raw);
    if(error.success)throw new AppError(error.data.code,409);
    const c=checkoutSchema.parse(raw),change=c.pending_change;
    if(!change || !c.provider_subscription_id)throw new AppError('PLAN_CHANGE_NOT_ALLOWED',409);
    if(c.fresh)await provider.changePlan(c.provider_subscription_id,change);
    const current=await provider.getSubscription(c.provider_subscription_id);
    if(current.amount!==change.amount || current.billingCycle!==change.billingCycle)throw new AppError('PLAN_CHANGE_RECONCILIATION_REQUIRED',503);
    return {status:'SCHEDULED' as const,effectiveAt:new Date(change.effectiveAt).toISOString()};
  }
  async receiveWebhook(input:WebhookInput) {return this.webhook(this.enabled().handleWebhook(input));}
  private async webhook(event:Notification) {
    const provider=this.enabled();let payment:ProviderPayment|null=null;let subscription:ProviderSubscription;let checkout:Checkout|null;
    if(event.topic==='payment') {
      payment=await provider.getPayment(event.resourceId);checkout=await this.repository.reference(payment.reference);
      if(!checkout)return;
      if(!checkout.provider_subscription_id)throw new AppError('WEBHOOK_RETRY_REQUIRED',503);
      subscription=await provider.getSubscription(checkout.provider_subscription_id);
    } else {
      let subscriptionId=event.resourceId;
      if(event.topic==='invoice') {
        const invoice=await provider.getInvoice(event.resourceId);subscriptionId=invoice.subscriptionId;
        if(invoice.paymentId)payment=await provider.getPayment(invoice.paymentId);
      }
      subscription=await provider.getSubscription(subscriptionId);checkout=await this.repository.reference(subscription.reference);
      if(!checkout)return;
    }
    const pending=checkout.pending_change;
    if(pending && payment?.status==='APPROVED' && payment.amount===pending.amount && Date.now()<Date.parse(pending.effectiveAt))throw new AppError('WEBHOOK_RETRY_REQUIRED',503);
    const currentTerms=subscription.amount===checkout.amount && subscription.currency===checkout.currency && subscription.billingCycle===checkout.billing_cycle;
    const pendingTerms=pending && subscription.amount===pending.amount && subscription.currency===pending.currency && subscription.billingCycle===pending.billingCycle;
    if(subscription.reference!==checkout.id || (checkout.provider_subscription_id && checkout.provider_subscription_id!==subscription.id)
      || (!currentTerms && !pendingTerms)
      || (payment && (payment.reference!==checkout.id || (payment.amount!==checkout.amount && payment.amount!==pending?.amount) || payment.currency!==checkout.currency)))throw new AppError('WEBHOOK_RECONCILIATION_FAILED',503);
    if(payment?.status==='APPROVED' && checkout.replaces_checkout_id && checkout.status!=='CANCELED') {
      const previous=await this.repository.reference(checkout.replaces_checkout_id);
      if(previous?.provider_subscription_id && previous.status!=='CANCELED') {
        await provider.cancelSubscription(previous.provider_subscription_id);
        await this.repository.cancel({userId:checkout.psychologist_id,role:'PSYCHOLOGIST'},previous.id);
      }
    }
    // Delivery IDs/signatures can change on retries. Deduplicate the authoritative provider state.
    const stateHash=createHash('sha256').update(JSON.stringify({subscription,payment})).digest('hex');
    await this.repository.apply({...event,eventId:stateHash,payloadHash:stateHash},checkout,subscription,payment);
  }
}
