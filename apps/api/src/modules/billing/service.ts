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
  constructor(private readonly repository:BillingRepository,private readonly entitlements:EntitlementService,private readonly provider:PaymentProvider|null,private readonly rootDomain='acolira.com.br') {}
  async plans(identity:Identity) {authorize('billing.manage',identity);return this.repository.catalog(identity);}
  async subscription(identity:Identity) {authorize('billing.manage',identity);await this.entitlements.ensure(identity);return this.repository.subscription(identity);}
  async features(identity:Identity) {authorize('billing.manage',identity);return this.entitlements.get(identity);}
  async events(identity:Identity,limit:number,offset:number) {authorize('billing.manage',identity);return this.repository.events(identity,limit,offset);}
  private hostname(slug:string|null|undefined) {return slug?`${slug}.${this.rootDomain}`:null;}
  async slug(identity:Identity) {authorize('billing.manage',identity);const row=await this.repository.slug(identity);return row?{...row,hostname:this.hostname(row.slug)!,enabled:row.status==='ACTIVE'&&await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE')}:null;}
  async slugAvailability(identity:Identity,slug:string) {authorize('billing.manage',identity);if(!await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE'))throw new AppError('FEATURE_NOT_AVAILABLE',403);return {available:await this.repository.slugAvailable(identity,slug)};}
  async professionalSpace(identity:Identity) {
    authorize('billing.manage',identity);
    const row=await this.repository.professionalSpace(identity);
    const enabled=await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE');
    if(!row)return {spaceName:null,welcomeMessage:null,accentTheme:'SAGE' as const,logoAvailable:false,slug:null,hostname:null,enabled,active:false,publicBio:null,guidance:null,registration:null,showCrp:false,showBio:false,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null};
    return {spaceName:row.space_name,welcomeMessage:row.welcome_message,accentTheme:row.accent_theme,logoAvailable:row.logo_available,slug:row.slug,hostname:row.slug&&row.slug_status==='ACTIVE'?this.hostname(row.slug):null,enabled,active:row.space_enabled,publicBio:row.public_bio,guidance:row.patient_guidance,registration:row.professional_registration,showCrp:row.show_crp,showBio:row.show_bio,siteUrl:row.site_url,schedulingUrl:row.scheduling_url,whatsappUrl:row.whatsapp_url,instagramUrl:row.instagram_url};
  }
  async setProfessionalSpace(identity:Identity,input:{spaceName:string|null;welcomeMessage:string|null;accentTheme:string;active:boolean;publicBio:string|null;guidance:string|null;registration:string|null;showCrp:boolean;showBio:boolean;siteUrl:string|null;schedulingUrl:string|null;whatsappUrl:string|null;instagramUrl:string|null}) {
    authorize('billing.manage',identity);
    if(!await this.repository.setProfessionalSpace(identity,input))throw new AppError('FEATURE_NOT_AVAILABLE',403);
    return this.professionalSpace(identity);
  }
  private assertLogo(bytes:Buffer,contentType:string) {
    if(bytes.length<32||bytes.length>524288)throw new AppError('INVALID_IMAGE',400);
    const png=contentType==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const jpeg=contentType==='image/jpeg'&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    const webp=contentType==='image/webp'&&bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WEBP';
    if(!png&&!jpeg&&!webp)throw new AppError('INVALID_IMAGE',400);
  }
  async setProfessionalLogo(identity:Identity,bytes:Buffer,contentType:string) {
    authorize('billing.manage',identity);this.assertLogo(bytes,contentType);
    if(!await this.repository.setProfessionalLogo(identity,bytes,contentType))throw new AppError('FEATURE_NOT_AVAILABLE',403);
    return this.professionalSpace(identity);
  }
  async clearProfessionalLogo(identity:Identity) {authorize('billing.manage',identity);if(!await this.repository.clearProfessionalLogo(identity))throw new AppError('FEATURE_NOT_AVAILABLE',403);return this.professionalSpace(identity);}
  async professionalLogo(identity:Identity) {authorize('billing.manage',identity);const row=await this.repository.professionalLogo(identity);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
  private patientView(row:Awaited<ReturnType<BillingRepository['patientProfessionalSpace']>>) {return row?{professionalName:row.professionalName,spaceName:row.spaceName,welcomeMessage:row.welcomeMessage,guidance:row.guidance,accentTheme:row.accentTheme,logoAvailable:row.logoAvailable,hostname:this.hostname(row.slug)}:null;}
  async patientProfessionalSpace(identity:Identity) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);return this.patientView(await this.repository.patientProfessionalSpace(identity));}
  async patientProfessionalSpaceBySlug(identity:Identity,slug:string) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);return this.patientView(await this.repository.patientProfessionalSpaceBySlug(identity,slug));}
  async patientProfessionalLogo(identity:Identity) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);const row=await this.repository.patientProfessionalLogo(identity);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
  async publicProfessionalSpace(slug:string) {const row=await this.repository.publicProfessionalSpace(slug);return row?{professionalName:row.professionalName,spaceName:row.spaceName,welcomeMessage:row.welcomeMessage,publicBio:row.publicBio,registration:row.registration,accentTheme:row.accentTheme,logoAvailable:row.logoAvailable,hostname:this.hostname(row.slug)!,siteUrl:row.siteUrl,schedulingUrl:row.schedulingUrl,whatsappUrl:row.whatsappUrl,instagramUrl:row.instagramUrl}:null;}
  async publicProfessionalLogo(slug:string) {const row=await this.repository.publicProfessionalLogo(slug);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
  async setSlug(identity:Identity,slug:string) {
    authorize('billing.manage',identity);
    try {if(!await this.repository.setSlug(identity,slug))throw new AppError('FEATURE_NOT_AVAILABLE',403);}
    catch(error) {if(z.object({code:z.literal('23505')}).safeParse(error).success)throw new AppError('SLUG_UNAVAILABLE',409);throw error;}
    return this.slug(identity);
  }
  async clearSlug(identity:Identity) {authorize('billing.manage',identity);if(!await this.repository.clearSlug(identity))throw new AppError('ACCESS_DENIED',403);return null;}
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
