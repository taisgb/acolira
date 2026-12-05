import { verifyMercadoPagoNotification } from '../../src/infrastructure/payments/mercadopago.js';
import { randomBytes,createHmac } from 'node:crypto';
import { afterAll,afterEach,beforeAll,beforeEach,describe,expect,it } from 'vitest';
import { v7 } from 'uuid';
import { createTestDatabase } from './helpers/database.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { BillingRecoveryWorker } from '../../src/modules/billing/worker.js';
import { probeBlockedRollback } from './helpers/rollback.js';
import { BillingService } from '../../src/modules/billing/service.js';
import { BillingRepository } from '../../src/modules/billing/repository.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import type { PaymentProvider,WebhookInput,CheckoutTerms,ProviderSubscription,ProviderPayment } from '../../src/infrastructure/payments/provider.js';
import type { PrivateStorage } from '../../src/infrastructure/storage/service.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { buildApp } from '../../src/app.js';
import type { Identity } from '../../src/security/authentication.js';
import { wav } from '../helpers/audio.js';

class FakeProvider implements PaymentProvider {
 handleWebhook(input:WebhookInput){return verifyMercadoPagoNotification(input,secret); }
 async createCustomer(){return {id:v7()};}
 async changePlan(id:string,t:{amount:number;currency:'BRL';billingCycle:'MONTHLY'|'ANNUAL';effectiveAt:string}) {const s=this.subscriptions.get(id)!;s.amount=t.amount;s.billingCycle=t.billingCycle;s.updatedAt=new Date().toISOString();}
 recoveryCalls=0;recoveryOverride:((reference:string,id:string|null)=>Promise<{subscription:ProviderSubscription;url:string|null}|null>)|null=null;
 async recoverCheckout(reference:string,id:string|null) {this.recoveryCalls++;if(this.recoveryOverride)return this.recoveryOverride(reference,id);const matches=[...this.subscriptions.values()].filter(s=>s.reference===reference && (!id||s.id===id));if(matches.length!==1)return null;const subscription=matches[0]!;return {subscription:{...subscription},url:subscription.status==='pending'?`https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=${subscription.id}`:null};}
 calls=0;fail=false;loseResponse=false;subscriptions=new Map<string,ProviderSubscription>();payments=new Map<string,ProviderPayment>();
 async createCheckout(t:CheckoutTerms) {this.calls++;if(this.fail)throw new Error('provider secret');const id=v7();this.subscriptions.set(id,{id,reference:t.id,status:'pending',updatedAt:new Date().toISOString(),amount:t.amount,currency:t.currency,billingCycle:t.billingCycle,customerId:null});if(this.loseResponse)throw new Error('response lost');return {id,url:`https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=${id}`};}
 async getSubscription(id:string) {return this.subscriptions.get(id)!;}
 async cancelSubscription(id:string) {const s=this.subscriptions.get(id)!;s.status='cancelled';s.updatedAt=new Date().toISOString();}
 async getPayment(id:string) {return this.payments.get(id)!;}
 async getInvoice(id:string) {return {subscriptionId:id,paymentId:null};}
}
class MemoryStorage implements PrivateStorage {
 objects=new Map<string,Buffer>();
 async put(k:string,b:Buffer){this.objects.set(k,Buffer.from(b));}
 async remove(k:string){this.objects.delete(k);}
 async download(k:string){return `https://private-storage.example/${k}?temporary=60`;}
}
const config=loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const secret=randomBytes(32).toString('hex'),provider=new FakeProvider(),storage=new MemoryStorage();
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,billing:BillingService,sessionItems:SessionItemService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;identity:Identity;token:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')}));care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});billing=new BillingService(new BillingRepository(db.runtime),care.entitlements,provider);sessionItems=new SessionItemService(db.runtime,crypto,storage);});
beforeEach(async()=>{await db.admin.query('TRUNCATE billing_private.recovery_jobs,care_private.mail_outbox');provider.fail=false;provider.loseResponse=false;provider.recoveryOverride=null;app=await buildApp(config,{auth,care,billing,sessionItems,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PSYCHOLOGIST'):Promise<User>{const email=`${v7()}@example.com`,password=randomBytes(20).toString('hex');await auth.register({email,password,role,displayName:'Pessoa'});const row=(await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1 RETURNING id',[email])).rows[0];return {id:row.id,identity:{userId:row.id,role},token:(await auth.login(email,password)).accessToken};}
const req=(who:User,method:'GET'|'POST'|'PUT'|'DELETE',url:string,payload?:object,headers:Record<string,string>={})=>app.inject({method,url,headers:{authorization:`Bearer ${who.token}`,...headers},...(payload?{payload}:{})});
async function price(code:string,cycle='MONTHLY'){return (await db.admin.query('SELECT r.id FROM app.plan_prices r JOIN app.plans p ON p.id=r.plan_id WHERE p.code=$1 AND r.billing_cycle=$2',[code,cycle])).rows[0].id as string;}
async function checkout(who:User,code:string,cycle='MONTHLY'){const response=await req(who,'POST','/api/v1/billing/checkouts',{priceId:await price(code,cycle)},{'idempotency-key':v7()});expect(response.statusCode,response.body).toBe(201);return {id:response.json().id as string,providerId:new URL(response.json().url).searchParams.get('preapproval_id')!};}
async function notify(topic:string,id:string,requestId=v7()) {const ts=String(Date.now()),manifest=`id:${id};request-id:${requestId};ts:${ts};`,signature=`ts=${ts},v1=${createHmac('sha256',secret).update(manifest).digest('hex')}`;const data={method:'POST' as const,url:`/api/v1/billing/webhooks/mercadopago?data.id=${id}&type=${topic}`,headers:{'x-signature':signature,'x-request-id':requestId},payload:{type:topic,data:{id}}};return {response:await app.inject(data),data};}
async function activate(who:User,code:string,cycle='MONTHLY') {const c=await checkout(who,code,cycle);const sub=provider.subscriptions.get(c.providerId)!;sub.status='authorized';sub.updatedAt=new Date().toISOString();const p:ProviderPayment={id:v7(),reference:c.id,status:'APPROVED',amount:sub.amount,currency:'BRL',periodStart:new Date().toISOString(),updatedAt:new Date().toISOString()};provider.payments.set(p.id,p);const n=await notify('payment',p.id);expect(n.response.statusCode,n.response.body).toBe(204);return {...c,payment:p};}
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[id,psych.id,patient.id]);return id;}

describe.sequential('SaaS billing and sessionItems content',()=>{
 it('seeds the six plans idempotently with approved prices and limits',async()=>{
  await db.migrator.query('SELECT billing_private.seed_catalog()');await db.migrator.query('SELECT billing_private.seed_catalog()');
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.plans')).rows[0].n).toBe(6);
  expect((await db.admin.query("SELECT code,patient_limit FROM app.plans WHERE kind='PAID' ORDER BY patient_limit")).rows).toEqual([{code:'ESSENTIAL',patient_limit:10},{code:'PROFESSIONAL',patient_limit:30},{code:'ADVANCED',patient_limit:60}]);
  expect((await db.admin.query("SELECT amount FROM app.plan_prices WHERE amount>0 ORDER BY amount")).rows.map(r=>r.amount)).toEqual([4990,8990,14990,49900,89900,149900]);
 });
 it('creates a 30 day/4 patient free trial automatically, without checkout',async()=>{
  const psych=await user();const row=(await db.admin.query('SELECT s.*,p.patient_limit FROM app.subscriptions s JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id WHERE psychologist_id=$1',[psych.id])).rows[0];
  expect(row.status).toBe('TRIALING');expect(row.trial_ends_at-row.trial_started_at).toBe(30*86400000);expect(row.patient_limit).toBe(4);expect(row.amount).toBe(0);expect(row.current_checkout_id).toBeNull();
  const response=await req(psych,'GET','/api/v1/subscriptions/me');expect(response.statusCode,response.body).toBe(200);expect(response.json().status).toBe('TRIALING');
  const ent=await care.entitlements.get(psych.identity);expect(ent.SELF_GUIDED_TOOLS).toBe(true);expect(ent.AUDIO_SESSION_ITEMS).toBe(false);expect(ent.ADVANCED_ANALYTICS).toBe(false);expect(ent.PDF_REPORTS).toBe(false);expect(ent.THERAPEUTIC_LIBRARY).toBe(false);
  const catalog=await req(psych,'GET','/api/v1/plans');expect(catalog.statusCode,catalog.body).toBe(200);expect(catalog.json().map((x:{code:string})=>x.code).sort()).toEqual(['ADVANCED','ESSENTIAL','PROFESSIONAL']);expect(catalog.body).not.toContain('BETA');
 });
 it('reports patient audio capability from active professional entitlements without exposing billing data',async()=>{
  const psych=await user(),patient=await user('PATIENT');
  let response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:false,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.body).not.toMatch(/plan|price|subscription|billing/i);

  await link(psych,patient);
  response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:false,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});

  await activate(psych,'PROFESSIONAL');
  response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:true,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});

  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL') WHERE psychologist_id=$1",[psych.id]);
  response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:false,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});

  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='GUEST'),status='GUEST',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL WHERE psychologist_id=$1",[psych.id]);
  response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:true,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});

  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='BETA'),status='BETA',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL WHERE psychologist_id=$1",[psych.id]);
  response=await req(patient,'GET','/api/v1/session-items/capabilities');
  expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({canCreateAudio:true,canManageDiscussion:true,audioDailyLimit:1,audioUsedToday:0});

  expect((await req(psych,'GET','/api/v1/session-items/capabilities')).statusCode).toBe(403);
 });
 it('denies patient checkout before any provider call and rejects mass assignment',async()=>{
  const patient=await user('PATIENT');const calls=provider.calls;expect((await req(patient,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':v7()})).statusCode).toBe(403);expect(provider.calls).toBe(calls);
  expect((await req(patient,'GET','/api/v1/subscriptions/me')).statusCode).toBe(403);
  const psych=await user();expect((await req(psych,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL'),amount:1},{'idempotency-key':v7()})).statusCode).toBe(400);
 });
 it('reuses successful idempotency keys and never repeats ambiguous provider POSTs',async()=>{
  const psych=await user(),key=v7(),body={priceId:await price('ESSENTIAL')};const first=await req(psych,'POST','/api/v1/billing/checkouts',body,{'idempotency-key':key});const calls=provider.calls;
  const second=await req(psych,'POST','/api/v1/billing/checkouts',body,{'idempotency-key':key});expect(second.json()).toEqual(first.json());expect(provider.calls).toBe(calls);
  const other=await user();provider.fail=true;const k=v7();expect((await req(other,'POST','/api/v1/billing/checkouts',body,{'idempotency-key':k})).statusCode).toBe(503);const failedCalls=provider.calls;provider.fail=false;
  expect((await req(other,'POST','/api/v1/billing/checkouts',body,{'idempotency-key':k})).statusCode).toBe(409);expect(provider.calls).toBe(failedCalls);
 });
 it('activates paid entitlements only after verified payment and deduplicates webhooks',async()=>{
  const psych=await user();const c=await checkout(psych,'PROFESSIONAL');const sub=provider.subscriptions.get(c.providerId)!;sub.status='authorized';
  expect((await notify('subscription_preapproval',sub.id)).response.statusCode).toBe(204);expect((await billing.subscription(psych.identity)).status).toBe('TRIALING');
  const payment:ProviderPayment={id:v7(),reference:c.id,status:'APPROVED',amount:8990,currency:'BRL',periodStart:new Date().toISOString(),updatedAt:new Date().toISOString()};provider.payments.set(payment.id,payment);
  const event=await notify('payment',payment.id);expect(event.response.statusCode,event.response.body).toBe(204);expect((await app.inject(event.data)).statusCode).toBe(204);
  expect((await notify('payment',payment.id)).response.statusCode).toBe(204);
  expect((await billing.subscription(psych.identity)).status).toBe('ACTIVE');expect((await care.entitlements.get(psych.identity)).PATIENT_LIMIT).toBe(30);
  expect((await db.admin.query('SELECT * FROM app.billing_events WHERE psychologist_id=$1',[psych.id])).rowCount).toBe(1);
  expect((await db.admin.query("SELECT * FROM app.audit_logs WHERE actor_user_id=$1 AND action='BILLING_RECONCILED'",[psych.id])).rowCount).toBe(2);
 });
 it('preserves paid access through cancellation until period end and rejects foreign cancellation',async()=>{
  const psych=await user(),other=await user();const c=await activate(psych,'ESSENTIAL');
  expect((await req(other,'POST',`/api/v1/billing/checkouts/${c.id}/cancel`)).statusCode).toBe(404);
  expect((await req(psych,'POST',`/api/v1/billing/checkouts/${c.id}/cancel`)).statusCode).toBe(204);
  expect((await billing.subscription(psych.identity)).status).toBe('CANCELED');expect(await care.entitlements.hasFeature(psych.identity,'EMOTIONAL_HISTORY')).toBe(true);
  await db.admin.query("UPDATE app.subscriptions SET current_period_start=now()-interval '32 days',current_period_end=now()-interval '1 day' WHERE psychologist_id=$1",[psych.id]);expect(await care.entitlements.hasFeature(psych.identity,'EMOTIONAL_HISTORY')).toBe(false);
 });
 it('removes paid access after a refund even when the subscription was already canceled',async()=>{
  const psych=await user();const c=await activate(psych,'PROFESSIONAL');await billing.cancel(psych.identity,c.id);c.payment.status='REVERSED';c.payment.updatedAt=new Date(Date.now()+1000).toISOString();
  expect((await notify('payment',c.payment.id)).response.statusCode).toBe(204);expect(await care.entitlements.hasFeature(psych.identity,'EMOTIONAL_HISTORY')).toBe(false);
 });
 it('upgrades via hosted checkout and replaces the old recurrence only after confirmed payment',async()=>{
  const psych=await user();const old=await activate(psych,'ESSENTIAL');const upgraded=await activate(psych,'ADVANCED');
  expect(provider.subscriptions.get(old.providerId)!.status).toBe('cancelled');expect(provider.subscriptions.get(upgraded.providerId)!.status).toBe('authorized');
  expect((await care.entitlements.get(psych.identity)).PATIENT_LIMIT).toBe(60);
 });
 it('schedules downgrade for the next paid cycle without taking away current audio access',async()=>{
  const psych=await user();const c=await activate(psych,'PROFESSIONAL');
  const response=await req(psych,'POST','/api/v1/subscriptions/me/change-plan',{priceId:await price('ESSENTIAL')},{'idempotency-key':v7()});
  expect(response.statusCode,response.body).toBe(200);expect(response.json().status).toBe('SCHEDULED');expect((await care.entitlements.get(psych.identity)).AUDIO_SESSION_ITEMS).toBe(true);
  // Advance the trusted paid boundary fixture; no client can change this column.
  const boundary=new Date(Date.now()-1000).toISOString();await db.admin.query("UPDATE billing_private.checkouts SET pending_change=jsonb_set(pending_change,'{effectiveAt}',to_jsonb($2::text)) WHERE id=$1",[c.id,boundary]);
  const p:ProviderPayment={id:v7(),reference:c.id,status:'APPROVED',amount:4990,currency:'BRL',periodStart:new Date().toISOString(),updatedAt:new Date().toISOString()};provider.payments.set(p.id,p);
  expect((await notify('payment',p.id)).response.statusCode).toBe(204);expect((await care.entitlements.get(psych.identity)).AUDIO_SESSION_ITEMS).toBe(false);expect((await care.entitlements.get(psych.identity)).PATIENT_LIMIT).toBe(10);
 });
 it('keeps professional slugs plan-gated, unique, reserved and protected against takeover',async()=>{
  const a=await user(),b=await user(),essential=await user();await activate(a,'ADVANCED');await activate(b,'ADVANCED');await activate(essential,'ESSENTIAL');
  const first=`professional-${v7().slice(-10)}`,second=`space-${v7().slice(-10)}`;
  expect((await req(a,'GET','/api/v1/me/professional-space/slug-availability?slug=admin')).json()).toEqual({available:false});
  expect((await req(a,'PUT','/api/v1/me/professional-slug',{slug:'admin'})).statusCode).toBe(409);
  expect((await req(a,'PUT','/api/v1/me/professional-slug',{slug:'taís'})).statusCode).toBe(400);
  expect((await req(a,'PUT','/api/v1/me/professional-slug',{slug:'ana--clinica'})).statusCode).toBe(400);
  const available=await req(a,'GET',`/api/v1/me/professional-space/slug-availability?slug=${first}`);expect(available.statusCode,available.body).toBe(200);expect(available.json()).toEqual({available:true});
  const accepted=await req(a,'PUT','/api/v1/me/professional-slug',{slug:first});expect(accepted.statusCode,accepted.body).toBe(200);expect(accepted.json().hostname).toBe(`${first}.acolira.com.br`);
  expect((await req(b,'PUT','/api/v1/me/professional-slug',{slug:first})).statusCode).toBe(409);
  expect((await req(essential,'PUT','/api/v1/me/professional-slug',{slug:'another-slug'})).statusCode).toBe(403);
  expect((await req(a,'PUT','/api/v1/me/professional-slug',{slug:second})).statusCode).toBe(200);
  expect((await req(b,'PUT','/api/v1/me/professional-slug',{slug:first})).statusCode).toBe(409);
 });
 it('publishes only opted-in professional-space fields and authorizes patients by relationship, not hostname',async()=>{
  const psych=await user(),other=await user(),patient=await user('PATIENT');await activate(psych,'ADVANCED');await activate(other,'ADVANCED');await link(psych,patient);
  const slug=`care-${v7().slice(-10)}`,otherSlug=`other-${v7().slice(-10)}`;
  expect((await req(psych,'PUT','/api/v1/me/professional-slug',{slug})).statusCode).toBe(200);
  expect((await req(other,'PUT','/api/v1/me/professional-slug',{slug:otherSlug})).statusCode).toBe(200);
  const configured=await req(psych,'PUT','/api/v1/me/professional-space',{
    spaceName:'Espaço de Pessoa',welcomeMessage:'Bem-vinda ao seu acompanhamento.',accentTheme:'PLUM',active:true,
    publicBio:'Atendimento clínico para pessoas adultas.',guidance:'Registre mudanças mais intensas de humor nesta semana.',registration:'CRP 03/12345',showCrp:true,showBio:true,
    siteUrl:'https://example.com',schedulingUrl:'https://example.com/agenda',whatsappUrl:null,instagramUrl:null
  });
  expect(configured.statusCode,configured.body).toBe(200);expect(configured.json()).toMatchObject({active:true,spaceName:'Espaço de Pessoa',guidance:'Registre mudanças mais intensas de humor nesta semana.'});
  const publicView=await app.inject({method:'GET',url:`/api/v1/public/professional-spaces/${slug}`});
  expect(publicView.statusCode,publicView.body).toBe(200);expect(publicView.json()).toMatchObject({spaceName:'Espaço de Pessoa',publicBio:'Atendimento clínico para pessoas adultas.',registration:'CRP 03/12345',siteUrl:'https://example.com'});expect(publicView.body).not.toContain('Registre mudanças mais intensas');
  const linked=await req(patient,'GET',`/api/v1/patient/professional-spaces/${slug}`);expect(linked.statusCode,linked.body).toBe(200);expect(linked.json()).toMatchObject({spaceName:'Espaço de Pessoa',guidance:'Registre mudanças mais intensas de humor nesta semana.'});
  const wrongSpace=await req(patient,'GET',`/api/v1/patient/professional-spaces/${otherSlug}`);expect(wrongSpace.statusCode,wrongSpace.body).toBe(200);expect(wrongSpace.json()).toBeNull();
  const unsafe=await req(psych,'PUT','/api/v1/me/professional-space',{
    spaceName:'Espaço de Pessoa',welcomeMessage:null,accentTheme:'SAGE',active:true,publicBio:null,guidance:null,registration:null,showCrp:false,showBio:false,
    siteUrl:'javascript:alert(1)',schedulingUrl:null,whatsappUrl:null,instagramUrl:null
  });expect(unsafe.statusCode).toBe(400);
  const disabled=await req(psych,'PUT','/api/v1/me/professional-space',{
    spaceName:'Espaço de Pessoa',welcomeMessage:'Bem-vinda ao seu acompanhamento.',accentTheme:'PLUM',active:false,
    publicBio:'Atendimento clínico para pessoas adultas.',guidance:'Registre mudanças mais intensas de humor nesta semana.',registration:'CRP 03/12345',showCrp:true,showBio:true,
    siteUrl:'https://example.com',schedulingUrl:'https://example.com/agenda',whatsappUrl:null,instagramUrl:null
  });expect(disabled.statusCode,disabled.body).toBe(200);expect(disabled.json()).toMatchObject({active:false,spaceName:'Espaço de Pessoa',registration:'CRP 03/12345'});
  expect((await app.inject({method:'GET',url:`/api/v1/public/professional-spaces/${slug}`})).json()).toBeNull();
  expect((await req(patient,'GET',`/api/v1/patient/professional-spaces/${slug}`)).json()).toBeNull();
 });
 it('makes GUEST private, free, nonexpiring and assignable only by trusted administration',async()=>{
  const psych=await user(),admin=await user('PATIENT');await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);
  await expect(withIdentity(db.runtime,{userId:admin.id,role:'ADMIN'},c=>c.query('SELECT billing_private.assign_guest($1,false)',[psych.id]))).rejects.toMatchObject({code:'42501'});
  await withIdentity(db.migrator,{userId:admin.id,role:'ADMIN'},c=>c.query('SELECT billing_private.assign_guest($1,false)',[psych.id]));
  const sub=await billing.subscription(psych.identity);expect(sub.status).toBe('GUEST');expect(sub.current_period_end).toBeNull();expect(sub.amount).toBe(0);expect(await care.entitlements.hasFeature(psych.identity,'EMOTIONAL_HISTORY')).toBe(true);
  expect((await req(psych,'GET','/api/v1/plans')).body).not.toContain('GUEST');expect((await req(psych,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':v7()})).statusCode).toBe(409);
 });
 it.each([['TRIAL',4],['ESSENTIAL',10],['PROFESSIONAL',30],['ADVANCED',60]] as const)('enforces %s capacity at %i active relationships and preserves existing access',async(code,limit)=>{
  const psych=await user();if(code!=='TRIAL')await activate(psych,code);
  const ids=Array.from({length:limit},()=>v7());
  for(const id of ids){await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PATIENT','Pessoa',now())",[id,`${id}@example.com`]);await link(psych,{id,identity:{userId:id,role:'PATIENT'},token:''});}
  const denied=await req(psych,'POST','/api/v1/invitations',{email:`${v7()}@example.com`});expect(denied.statusCode,denied.body).toBe(403);expect(denied.json().code).toBe('PATIENT_LIMIT_REACHED');
  expect(await care.entitlements.hasFeature(psych.identity,'EMOTIONAL_HISTORY')).toBe(true);
  const rel=(await db.admin.query('SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 LIMIT 1',[psych.id])).rows[0].id;
  await care.relationships.end(psych.identity,rel);expect((await req(psych,'POST','/api/v1/invitations',{email:`${v7()}@example.com`})).statusCode).toBe(201);
 });
 it('keeps next-session text private to the patient regardless of relationship state',async()=>{
  const a=await user(),b=await user(),patient=await user('PATIENT');const rel=await link(a,patient);
  const item=await sessionItems.text(patient.identity,'SESSION CONTENT');
  await expect(sessionItems.get(a.identity,item.id)).rejects.toMatchObject({statusCode:403});await expect(sessionItems.get(b.identity,item.id)).rejects.toMatchObject({statusCode:403});
  await care.relationships.end(patient.identity,rel);await expect(sessionItems.get(a.identity,item.id)).rejects.toMatchObject({statusCode:403});expect((await sessionItems.get(patient.identity,item.id)).content).toBe('SESSION CONTENT');
 });
 it.each(['PROFESSIONAL','ADVANCED'])('allows valid audio for %s and retains it after downgrade',async code=>{
  const psych=await user(),patient=await user('PATIENT');await activate(psych,code);const rel=await link(psych,patient);
  const response=await app.inject({method:'POST',url:`/api/v1/session-items/audio`,headers:{authorization:`Bearer ${patient.token}`,'content-type':'audio/wav'},payload:wav(60)});
  expect(response.statusCode,response.body).toBe(201);const id=response.json().id;expect(response.json().durationSeconds).toBe(60);await expect(sessionItems.download(psych.identity,id)).rejects.toMatchObject({statusCode:403});expect((await sessionItems.download(patient.identity,id)).expiresIn).toBe(60);
  const keyCount=storage.objects.size;await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL') WHERE psychologist_id=$1",[psych.id]);
  await expect(sessionItems.audio(patient.identity,wav(1))).rejects.toMatchObject({code:'FEATURE_NOT_AVAILABLE'});expect(storage.objects.size).toBe(keyCount);await expect(sessionItems.download(psych.identity,id)).rejects.toMatchObject({statusCode:403});expect((await sessionItems.download(patient.identity,id)).expiresIn).toBe(60);
  await care.relationships.end(patient.identity,rel);await expect(sessionItems.download(psych.identity,id)).rejects.toMatchObject({statusCode:403});expect((await sessionItems.download(patient.identity,id)).expiresIn).toBe(60);
 });
 it('rejects audio over 60s from actual bytes and blocks Essencial audio but permits text',async()=>{
  const psych=await user(),patient=await user('PATIENT');await link(psych,patient);
  await expect(sessionItems.audio(patient.identity,wav(61))).rejects.toMatchObject({code:'AUDIO_TOO_LONG'});
  await activate(psych,'ESSENTIAL');await expect(sessionItems.audio(patient.identity,wav(1))).rejects.toMatchObject({code:'FEATURE_NOT_AVAILABLE'});await expect(sessionItems.text(patient.identity,'texto')).resolves.toHaveProperty('id');
 });
 it('isolates billing and sessionItems tables under direct RLS and denies unauthorized writes',async()=>{
  const psych=await user(),other=await user(),patient=await user('PATIENT');await activate(psych,'ESSENTIAL');await link(psych,patient);const item=await sessionItems.text(patient.identity,'confidential');
  await withIdentity(db.runtime,other.identity,async c=>{expect((await c.query('SELECT * FROM app.billing_events WHERE psychologist_id=$1',[psych.id])).rowCount).toBe(0);expect((await c.query('SELECT * FROM app.subscriptions WHERE psychologist_id=$1',[psych.id])).rowCount).toBe(0);expect((await c.query('SELECT * FROM app.session_items WHERE id=$1',[item.id])).rowCount).toBe(0);});
  await expect(withIdentity(db.runtime,psych.identity,c=>c.query("UPDATE app.subscriptions SET status='GUEST' WHERE psychologist_id=$1",[psych.id]))).rejects.toMatchObject({code:'42501'});
  await expect(withIdentity(db.runtime,patient.identity,c=>c.query("INSERT INTO app.session_items(id,patient_id,type,text_content_encrypted) VALUES($1,$2,'TEXT','{}')",[v7(),other.id]))).rejects.toMatchObject({code:'42501'});
 });
 it('denies ADMIN and nonowners across sessionItems item read, upload, deletion and audio download',async()=>{
  const psych=await user(),patient=await user('PATIENT'),other=await user('PATIENT'),admin=await user('PATIENT');
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych.id]);await link(psych,patient);const item=await sessionItems.audio(patient.identity,wav(1));await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);
  const actor:Identity={userId:admin.id,role:'ADMIN'};
  for(const operation of [()=>sessionItems.get(actor,item.id),()=>sessionItems.download(actor,item.id),()=>sessionItems.audio(actor,wav(1)),()=>sessionItems.text(actor,'forged'),()=>sessionItems.remove(actor,item.id)])await expect(operation()).rejects.toMatchObject({statusCode:403});
  await withIdentity(db.runtime,actor,async c=>{expect((await c.query('SELECT id FROM app.session_items WHERE id=$1',[item.id])).rowCount).toBe(0);expect((await c.query('UPDATE app.session_items SET deleted_at=now() WHERE id=$1',[item.id])).rowCount).toBe(0);});
  for(const url of [`/api/v1/session-items/${item.id}`,`/api/v1/session-items/${item.id}/audio-url`])expect((await req(other,url.endsWith('audio-url')?'POST':'GET',url)).statusCode).toBe(404);
  expect((await req(other,'DELETE',`/api/v1/session-items/${item.id}`)).statusCode).toBe(404);expect((await req(psych,'DELETE',`/api/v1/session-items/${item.id}`)).statusCode).toBe(403);
 });

 it('keeps next-session text and audio patient-private regardless of history consent or future professionals',async()=>{
  const patient=await user('PATIENT'),first=await user(),next=await user();
  const text=await sessionItems.text(patient.identity,'BEFORE LINK');
  await expect(sessionItems.audio(patient.identity,wav(1))).rejects.toMatchObject({code:'FEATURE_NOT_AVAILABLE'});
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[first.id]);const firstLink=await link(first,patient),audio=await sessionItems.audio(patient.identity,wav(1));
  await expect(sessionItems.get(first.identity,text.id)).rejects.toMatchObject({statusCode:403});
  await care.relationships.setConsent(patient.identity,firstLink,'ALL_HISTORY');await expect(sessionItems.get(first.identity,text.id)).rejects.toMatchObject({statusCode:403});
  await care.relationships.setConsent(patient.identity,firstLink,'NONE');
  await expect(sessionItems.download(first.identity,audio.id)).rejects.toMatchObject({statusCode:403});
  await care.relationships.end(first.identity,firstLink);const nextLink=await link(next,patient);
  for(const id of [text.id,audio.id])await expect(sessionItems.get(next.identity,id)).rejects.toMatchObject({statusCode:403});
  await care.relationships.setConsent(patient.identity,nextLink,'ALL_HISTORY');await expect(sessionItems.download(next.identity,audio.id)).rejects.toMatchObject({statusCode:403});
  expect((await sessionItems.get(patient.identity,text.id)).content).toBe('BEFORE LINK');expect((await sessionItems.download(patient.identity,audio.id)).expiresIn).toBe(60);
 });
 it('uses canonical HTTP routes without recipient, share flags, or legacy endpoints',async()=>{
  const patient=await user('PATIENT'),psych=await user(),other=await user(),outsider=await user('PATIENT');await link(psych,patient);
  const created=await req(patient,'POST','/api/v1/session-items',{content:'PRIVATE NEXT SESSION'});expect(created.statusCode,created.body).toBe(201);const id=created.json().id;
  const listing=await req(psych,'GET',`/api/v1/psychologist/patients/${patient.id}/session-items`);expect(listing.statusCode,listing.body).toBe(200);expect(listing.json()).toMatchObject([{id,content:'PRIVATE NEXT SESSION'}]);expect((await req(psych,'GET',`/api/v1/session-items/${id}`)).statusCode).toBe(403);
  expect((await req(other,'GET',`/api/v1/session-items/${id}`)).statusCode).toBe(403);expect((await req(outsider,'GET',`/api/v1/session-items/${id}`)).statusCode).toBe(404);
  for(const extra of [{is_shared:false},{shared_at:new Date().toISOString()},{share_with_psychologist:false},{psychologistId:psych.id},{relationshipId:v7()},{createdAt:'2000-01-01T00:00:00Z'}])expect((await req(patient,'POST','/api/v1/session-items',{content:'text',...extra})).statusCode).toBe(400);
  for(const url of ['/api/v1/session-notes','/api/v1/shared-session-items/'+id,'/api/v1/relationships/'+v7()+'/shared-session-items/text'])expect((await req(patient,'GET',url)).statusCode).toBe(404);
  expect((await db.admin.query("SELECT to_regclass('app.private_session_notes') AS notes,to_regclass('app.shared_session_items') AS shared")).rows[0]).toEqual({notes:null,shared:null});
 });
 it('shares next-session content only with the current authorized professional and respects consent and revocation',async()=>{
  const psych=await user(),other=await user(),patient=await user('PATIENT');
  const before=await req(patient,'POST','/api/v1/session-items',{content:'BEFORE LINK'});expect(before.statusCode).toBe(201);
  const rel=await link(psych,patient);
  const path=`/api/v1/psychologist/patients/${patient.id}/session-items`;
  expect((await req(psych,'GET',path)).json()).toEqual([]);
  expect((await req(other,'GET',path)).statusCode).toBe(404);
  expect((await req(patient,'GET',path)).statusCode).toBe(403);
  const now=await req(patient,'POST','/api/v1/session-items',{content:'AFTER LINK'});expect(now.statusCode).toBe(201);
  const limited=await req(psych,'GET',path);expect(limited.statusCode,limited.body).toBe(200);
  expect(limited.json().map((x:{content:string})=>x.content)).toEqual(['AFTER LINK']);
  await care.relationships.setConsent(patient.identity,rel,'ALL_HISTORY');
  const full=await req(psych,'GET',path);expect(full.statusCode,full.body).toBe(200);
  expect(full.json().map((x:{content:string})=>x.content)).toEqual(['AFTER LINK','BEFORE LINK']);
  await care.relationships.end(psych.identity,rel);
  expect((await req(psych,'GET',path)).statusCode).toBe(404);
  expect((await req(patient,'GET','/api/v1/session-items')).json().length).toBeGreaterThanOrEqual(2);
 });
 it('allows read-only shared audio through the professional route but rejects other patients and linked outsiders',async()=>{
  const psych=await user(),other=await user(),patient=await user('PATIENT');
  await activate(psych,'PROFESSIONAL');await link(psych,patient);
  const upload=await app.inject({method:'POST',url:'/api/v1/session-items/audio',headers:{authorization:`Bearer ${patient.token}`,'content-type':'audio/wav'},payload:wav(1)});
  expect(upload.statusCode,upload.body).toBe(201);
  const itemId=upload.json().id as string;
  const url=`/api/v1/psychologist/patients/${patient.id}/session-items/${itemId}/audio-url`;
  const good=await req(psych,'POST',url);expect(good.statusCode,good.body).toBe(200);
  expect(good.json()).toMatchObject({expiresIn:60});
  expect((await req(other,'POST',url)).statusCode).toBe(404);
  expect((await req(patient,'POST',url)).statusCode).toBe(403);
  const second=await user('PATIENT');
  expect((await req(psych,'POST',`/api/v1/psychologist/patients/${second.id}/session-items/${itemId}/audio-url`)).statusCode).toBe(404);
 });
 it('enforces audio entitlement in SQL and rechecks it after storage upload',async()=>{
  const psych=await user(),patient=await user('PATIENT');await activate(psych,'ESSENTIAL');await link(psych,patient);
  const insert=()=>withIdentity(db.runtime,patient.identity,c=>c.query("INSERT INTO app.session_items(id,patient_id,type,audio_storage_key,audio_duration_seconds,audio_size_bytes) VALUES($1,$2,'AUDIO',$3,1,16044)",[v7(),patient.id,v7()]));
  await expect(insert()).rejects.toMatchObject({code:'42501'});
  await activate(psych,'PROFESSIONAL');let removed=false;
  const delayedStorage:PrivateStorage={put:async()=>{await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL') WHERE psychologist_id=$1",[psych.id]);},remove:async()=>{removed=true;},download:async()=>{throw new Error('must not download');}};
  await expect(new SessionItemService(db.runtime,crypto,delayedStorage).audio(patient.identity,wav(1))).rejects.toMatchObject({code:'42501'});expect(removed).toBe(false); // Retain uncertain PUTs for safe inventory reconciliation.;
  expect((await sessionItems.list(patient.identity,patient.id,30,0))).toHaveLength(0);
 });

 async function uncertain(who:User) {
  const key=v7();provider.loseResponse=true;
  const created=await req(who,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':key});
  provider.loseResponse=false;expect(created.statusCode,created.body).toBe(503);
  const status=await req(who,'GET','/api/v1/billing/checkouts/by-key/'+key);expect(status.statusCode,status.body).toBe(200);expect(status.json().status).toBe('UNCERTAIN');return {key,id:status.json().id as string};
 }
 it('recovers a lost checkout response, preserving its reference and trial until financial confirmation',async()=>{
  const who=await user(),c=await uncertain(who),calls=provider.calls;
  const recovered=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});
  expect(recovered.statusCode,recovered.body).toBe(200);expect(recovered.json().status).toBe('READY');expect(recovered.json().url).toContain('preapproval_id=');
  expect(recovered.headers['cache-control']).toBe('private, no-store');expect(recovered.body).not.toMatch(/psychologist_id|provider_subscription_id|idempotency_key|customerId/);
  expect((await billing.subscription(who.identity)).status).toBe('TRIALING');expect(provider.calls).toBe(calls);
  const retry=await req(who,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':c.key});expect(retry.statusCode,retry.body).toBe(201);expect(retry.json().url).toBe(recovered.json().url);expect(provider.calls).toBe(calls);
 });
 it('keeps absent provider results unresolved and blocks a fresh checkout',async()=>{
  const who=await user(),c=await uncertain(who);provider.recoveryOverride=async()=>null;const calls=provider.calls;
  expect((await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})).statusCode).toBe(409);
  expect((await req(who,'GET','/api/v1/billing/checkouts/'+c.id)).json().status).toBe('UNCERTAIN');
  expect((await req(who,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':v7()})).statusCode).toBe(409);expect(provider.calls).toBe(calls);
 });
 it('denies foreign keys and IDs, patients, anonymous requests and forged recovery terms before provider access',async()=>{
  const who=await user(),other=await user(),patient=await user('PATIENT'),c=await uncertain(who),calls=provider.recoveryCalls;
  for(const route of ['/api/v1/billing/checkouts/'+c.id,'/api/v1/billing/checkouts/by-key/'+c.key]) {
   expect((await req(other,'GET',route)).statusCode).toBe(404);expect((await req(patient,'GET',route)).statusCode).toBe(403);expect((await app.inject({method:'GET',url:route})).statusCode).toBe(401);
  }
  expect((await req(other,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})).statusCode).toBe(404);
  expect((await req(patient,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})).statusCode).toBe(403);
  expect((await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{amount:1,providerSubscriptionId:v7()})).statusCode).toBe(400);expect(provider.recoveryCalls).toBe(calls);
  await expect(billing.reconcileCheckout({userId:who.id,role:'ADMIN'},c.id)).rejects.toMatchObject({statusCode:403});
  expect(await withIdentity(db.runtime,other.identity,async client=>(await client.query('SELECT billing_api.checkout_by_key($1) AS result',[c.key])).rows[0].result)).toBeNull();
  await expect(db.runtime.query('SELECT * FROM billing_private.checkouts')).rejects.toMatchObject({code:'42501'});
 });
 it.each(['reference','amount','currency','billingCycle'] as const)('rejects mismatched provider %s without changing local state',async field=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;
  provider.recoveryOverride=async()=>({subscription:{...sub,[field]:field==='reference'?v7():field==='amount'?1:field==='currency'?'USD':'ANNUAL'},url:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id='+sub.id});
  expect((await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})).statusCode).toBe(409);expect((await req(who,'GET','/api/v1/billing/checkouts/'+c.id)).json().status).toBe('UNCERTAIN');
 });
 it('does not grant paid access from an authorized subscription without a payment webhook',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;sub.status='authorized';
  const result=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});expect(result.statusCode,result.body).toBe(200);expect(result.json().url).toBeNull();expect((await billing.subscription(who.identity)).status).toBe('TRIALING');
  const payment:ProviderPayment={id:v7(),reference:c.id,status:'APPROVED',amount:4990,currency:'BRL',periodStart:new Date().toISOString(),updatedAt:new Date().toISOString()};provider.payments.set(payment.id,payment);expect((await notify('payment',payment.id)).response.statusCode).toBe(204);expect((await billing.subscription(who.identity)).status).toBe('ACTIVE');
 });
 it('serializes concurrent recovery with one audit event and ignores a late creation failure',async()=>{
  const who=await user(),c=await uncertain(who),calls=provider.calls;
  const results=await Promise.all([1,2].map(()=>req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})));for(const result of results)expect(result.statusCode,result.body).toBe(200);
  await new BillingRepository(db.runtime).finish(who.identity,c.id,null,null);
  expect((await req(who,'GET','/api/v1/billing/checkouts/'+c.id)).json().status).toBe('READY');expect(provider.calls).toBe(calls);
  expect((await db.admin.query("SELECT count(*)::int n FROM app.audit_logs WHERE resource_id=$1 AND action='CHECKOUT_RECOVERED'",[c.id])).rows[0].n).toBe(1);
 });
 it('does not resurrect a checkout canceled while its recovery query was in flight',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;
  provider.recoveryOverride=async()=>{await new BillingRepository(db.runtime).cancel(who.identity,c.id);return {subscription:{...sub},url:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id='+sub.id};};
  const result=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});expect(result.statusCode,result.body).toBe(200);expect(result.json().status).toBe('CANCELED');expect(result.json().url).toBeNull();
 });
 it('rejects a recovery snapshot older than a concurrently applied webhook',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;
  provider.recoveryOverride=async()=>{const old={...sub};sub.updatedAt=new Date(Date.now()+1000).toISOString();expect((await notify('subscription_preapproval',sub.id)).response.statusCode).toBe(204);return {subscription:old,url:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id='+sub.id};};
  const result=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});expect(result.statusCode,result.body).toBe(409);
  expect((await db.admin.query('SELECT provider_updated_at FROM billing_private.checkouts WHERE id=$1',[c.id])).rows[0].provider_updated_at.toISOString()).toBe(sub.updatedAt);
 });

 it('recovers a CREATING checkout after an interrupted process',async()=>{
  const who=await user(),c=await uncertain(who);await db.admin.query("UPDATE billing_private.checkouts SET status='CREATING' WHERE id=$1",[c.id]);
  const response=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});expect(response.statusCode,response.body).toBe(200);expect(response.json().status).toBe('READY');
 });
 it('records confirmed provider cancellation and never offers its URL',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;sub.status='cancelled';
  const response=await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{});expect(response.statusCode,response.body).toBe(200);expect(response.json()).toMatchObject({status:'CANCELED',url:null});expect((await billing.subscription(who.identity)).status).toBe('TRIALING');
  const calls=provider.recoveryCalls;expect((await req(who,'POST','/api/v1/billing/checkouts/'+c.id+'/reconcile',{})).statusCode).toBe(200);expect(provider.recoveryCalls).toBe(calls);
 });
 it('rechecks active identity after the provider read and denies direct patient/admin SQL recovery',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!,patient=await user('PATIENT');
  const repository=new BillingRepository(db.runtime);
  for(const identity of [patient.identity,{userId:who.id,role:'ADMIN' as const}])await expect(repository.recover(identity,c.id,sub,null)).rejects.toMatchObject({code:'42501'});
  provider.recoveryOverride=async()=>{await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[who.id]);return {subscription:sub,url:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id='+sub.id};};
  await expect(billing.reconcileCheckout(who.identity,c.id)).rejects.toMatchObject({code:'42501'});expect((await db.admin.query('SELECT status FROM billing_private.checkouts WHERE id=$1',[c.id])).rows[0].status).toBe('UNCERTAIN');
 });

 const worker=()=>new BillingRecoveryWorker(db.runtime,billing);
 const due=async(id:string)=>{await db.admin.query("UPDATE billing_private.recovery_jobs SET available_at=now()-interval '1 second' WHERE checkout_id=$1",[id]);};
 const job=async(id:string)=>(await db.admin.query('SELECT * FROM billing_private.recovery_jobs WHERE checkout_id=$1',[id])).rows[0];
 it('queues creation atomically and completes ordinary successful checkouts without polling',async()=>{
  const who=await user(),c=await checkout(who,'ESSENTIAL');expect((await job(c.id)).status).toBe('DONE');expect(await worker().runOne()).toBe('EMPTY');
  const other=await user(),u=await uncertain(other);expect((await job(u.id)).status).toBe('PENDING');expect(await worker().runOne()).toBe('EMPTY');expect((await job(u.id)).attempts).toBe(0);
  expect((await db.runtime.query('SELECT billing_api.finish_checkout_recovery($1,NULL,true,NULL) AS result',[u.id])).rows[0].result).toBe('SKIPPED');expect((await job(u.id)).status).toBe('PENDING');
 });
 it('recovers an uncertain checkout in background without creating or activating a subscription',async()=>{
  const who=await user(),c=await uncertain(who),calls=provider.calls;await due(c.id);
  expect(await worker().runOne()).toBe('DONE');expect(provider.calls).toBe(calls);expect((await job(c.id)).attempts).toBe(1);expect((await billing.subscription(who.identity)).status).toBe('TRIALING');
  const view=await req(who,'GET','/api/v1/billing/checkouts/'+c.id+'/recovery');expect(view.statusCode,view.body).toBe(200);expect(view.json()).toMatchObject({status:'DONE',attempts:1,nextAttemptAt:null,lastCode:null});expect(view.body).not.toMatch(/claim_id|lease_until|psychologist|email|token/);expect(view.headers['cache-control']).toBe('private, no-store');
  const other=await user(),patient=await user('PATIENT');expect((await req(other,'GET','/api/v1/billing/checkouts/'+c.id+'/recovery')).statusCode).toBe(404);expect((await req(patient,'GET','/api/v1/billing/checkouts/'+c.id+'/recovery')).statusCode).toBe(403);await expect(billing.recoveryStatus({userId:who.id,role:'ADMIN'},c.id)).rejects.toMatchObject({statusCode:403});
  await expect(db.runtime.query('SELECT * FROM billing_private.recovery_jobs')).rejects.toMatchObject({code:'42501'});
 });
 it('lets only one concurrent instance reserve a task',async()=>{
  const who=await user(),c=await uncertain(who);await due(c.id);const calls=provider.recoveryCalls;
  expect((await Promise.all([worker().runOne(),worker().runOne()])).sort()).toEqual(['DONE','EMPTY']);expect(provider.recoveryCalls-calls).toBe(1);expect((await job(c.id)).attempts).toBe(1);
 });
 it('recovers an abandoned lease and rejects acknowledgement from the old worker',async()=>{
  const who=await user(),c=await uncertain(who);await due(c.id);const old=v7(),next=v7();
  expect((await db.runtime.query('SELECT * FROM billing_api.claim_checkout_recovery($1)',[old])).rowCount).toBe(1);
  expect(await worker().runOne()).toBe('EMPTY');await db.admin.query("UPDATE billing_private.recovery_jobs SET lease_until=now()-interval '1 second' WHERE checkout_id=$1",[c.id]);
  expect((await db.runtime.query('SELECT * FROM billing_api.claim_checkout_recovery($1)',[next])).rowCount).toBe(1);
  expect((await db.runtime.query('SELECT billing_api.finish_checkout_recovery($1,$2,true,NULL) AS result',[c.id,old])).rows[0].result).toBe('SKIPPED');expect((await job(c.id)).claim_id).toBe(next);
  await db.admin.query("UPDATE billing_private.recovery_jobs SET lease_until=now()-interval '1 second' WHERE checkout_id=$1",[c.id]);expect(await worker().runOne()).toBe('DONE');expect((await job(c.id)).attempts).toBe(3);
 });
 it('retries with backoff then requires review after six attempts, without releasing a fresh checkout',async()=>{
  const who=await user(),c=await uncertain(who);provider.recoveryOverride=async()=>null;
  for(let attempt=1;attempt<=6;attempt++){await due(c.id);expect(await worker().runOne()).toBe(attempt===6?'REVIEW':'RETRY');const j=await job(c.id);expect(j.attempts).toBe(attempt);expect(j.claim_id).toBeNull();if(attempt<6)expect(j.available_at.getTime()).toBeGreaterThan(Date.now()+110000);}
  expect(await worker().runOne()).toBe('EMPTY');expect((await job(c.id)).status).toBe('REVIEW');expect((await db.admin.query("SELECT count(*)::int n FROM app.audit_logs WHERE action='CHECKOUT_RECOVERY_REVIEW' AND resource_id=$1",[c.id])).rows[0].n).toBe(1);
  expect((await req(who,'POST','/api/v1/billing/checkouts',{priceId:await price('ESSENTIAL')},{'idempotency-key':v7()})).statusCode).toBe(409);
  provider.recoveryOverride=null;await billing.reconcileCheckout(who.identity,c.id);expect((await job(c.id)).status).toBe('DONE');expect((await job(c.id)).attempts).toBe(6);
 });
 it('expires old work and cancels inactive accounts before provider access',async()=>{
  const a=await user(),b=await user(),ca=await uncertain(a),cb=await uncertain(b);await due(ca.id);await due(cb.id);const calls=provider.recoveryCalls;
  await db.admin.query("UPDATE billing_private.recovery_jobs SET expires_at=now()-interval '1 second' WHERE checkout_id=$1",[ca.id]);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[b.id]);
  expect(await worker().runOne()).toBe('EMPTY');expect((await job(ca.id)).status).toBe('REVIEW');expect((await job(ca.id)).last_code).toBe('EXPIRED');expect((await job(cb.id)).status).toBe('CANCELED');expect(provider.recoveryCalls).toBe(calls);
 });
 it('keeps cancellation authoritative while a background query is running',async()=>{
  const who=await user(),c=await uncertain(who),sub=[...provider.subscriptions.values()].find(s=>s.reference===c.id)!;await due(c.id);
  provider.recoveryOverride=async()=>{await new BillingRepository(db.runtime).cancel(who.identity,c.id);return {subscription:sub,url:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id='+sub.id};};
  expect(await worker().runOne()).toBe('SKIPPED');expect((await job(c.id)).status).toBe('CANCELED');expect((await job(c.id)).claim_id).toBeNull();
 });
 it('persists only a safe failure code after an unexpected worker failure',async()=>{
  const who=await user(),c=await uncertain(who);await due(c.id);
  const failing=new BillingRecoveryWorker(db.runtime,{reconcileCheckout:async()=>{throw new Error('SECRET provider credentials');}});
  expect(await failing.runOne()).toBe('RETRY');const j=await job(c.id);expect(j.last_code).toBe('INTERNAL_RETRY');expect(JSON.stringify(j)).not.toContain('SECRET');
 });
 it('refuses rollback while jobs need recovery or review',async()=>{
  const who=await user(),c=await uncertain(who);
  await expect(probeBlockedRollback(db.migrator,'0021_billing_worker'))
    .rejects.toThrow('Unresolved billing recovery jobs');
  expect((await job(c.id)).status).toBe('PENDING');
 });
});
