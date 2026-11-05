import { createHmac,randomBytes } from 'node:crypto';
import { describe,expect,it,vi } from 'vitest';
import { inspectWav } from '../../src/infrastructure/storage/audio.js';
import { wav } from '../helpers/audio.js';
import { verifyMercadoPagoNotification,MercadoPagoPaymentProvider } from '../../src/infrastructure/payments/mercadopago.js';
import { loadBillingConfig } from '../../src/modules/billing/config.js';
import { loadStorageConfig,S3PrivateStorage } from '../../src/infrastructure/storage/service.js';
import { S3Client } from '@aws-sdk/client-s3';

describe('payment boundary and media validation',()=>{
 it('validates and normalizes provider topics inside PaymentProvider.handleWebhook',()=>{
  const secret=randomBytes(32).toString('hex'),ts=String(Date.now()),resourceId='abc123',requestId='request-1';
  const signature=`ts=${ts},v1=${createHmac('sha256',secret).update(`id:${resourceId};request-id:${requestId};ts:${ts};`).digest('hex')}`;
  const provider=new MercadoPagoPaymentProvider(loadBillingConfig({MP_WEBHOOK_SECRET:secret}));
  for(const [topic,normalized] of [['subscription_preapproval','subscription'],['subscription_authorized_payment','invoice'],['payment','payment']]) {
   const input={signature,requestId,resourceId,topic:topic!,body:{type:topic,data:{id:resourceId}}};
   expect(provider.handleWebhook(input).topic).toBe(normalized);expect(()=>provider.handleWebhook({...input,signature:undefined})).toThrow('INVALID_WEBHOOK');
  }
 });
 it('accepts PCM WAV at 60 seconds and rejects 60 seconds plus one sample',()=>{
  expect(inspectWav(wav(60)).duration).toBe(60);expect(()=>inspectWav(wav(60+1/8000))).toThrow('AUDIO_TOO_LONG');
  // Legacy DB CHECK remains 12 MiB; new uploads are restricted to 5 MiB.
  expect(()=>inspectWav(wav(60,48000))).toThrow('INVALID_AUDIO');
 });
 it('rejects duration tricks, truncated data, forged byte rate and appended/chained content',()=>{
  const wrongRate=wav(61);wrongRate.writeUInt32LE(999999,28);
  const wrongSize=wav(61);wrongSize.writeUInt32LE(16000,40);
  const compressed=wav(1);compressed.writeUInt16LE(3,20);
  for(const data of [wrongRate,wrongSize,compressed,wav(1).subarray(0,100),Buffer.concat([wav(1),wav(1)]),Buffer.from('not audio')])expect(()=>inspectWav(data)).toThrow('INVALID_AUDIO');
 });
 it('verifies signed IDs and timestamp freshness; does not trust the webhook body',()=>{
  const secret=randomBytes(32).toString('hex'),now=Date.now(),ts=String(now),resourceId='abc123',requestId='request-1';
  const signature=`ts=${ts},v1=${createHmac('sha256',secret).update(`id:${resourceId};request-id:${requestId};ts:${ts};`).digest('hex')}`;
  const input={signature,requestId,resourceId,topic:'payment',body:{type:'payment',data:{id:resourceId},status:'approved',amount:1}};
  expect(verifyMercadoPagoNotification(input,secret,now).resourceId).toBe(resourceId);
  for(const altered of [{...input,resourceId:'other'},{...input,signature:signature+'00'},{...input,body:{type:'payment',data:{id:'other'}}},{...input,requestId:undefined}])expect(()=>verifyMercadoPagoNotification(altered,secret,now)).toThrow('INVALID_WEBHOOK');
  expect(()=>verifyMercadoPagoNotification(input,secret,now+300001)).toThrow('INVALID_WEBHOOK');
 });
 it('uses hosted pending checkout with server prices and no card fields',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({id:'sub123',init_point:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=sub123'})));
  const config=loadBillingConfig({BILLING_PROVIDER:'mercadopago',MP_ACCESS_TOKEN:'test-token',MP_WEBHOOK_SECRET:'s'.repeat(32),MP_COLLECTOR_ID:'123',BILLING_RETURN_URL:'https://app.example/billing'});
  const p=new MercadoPagoPaymentProvider(config,transport);
  await p.createCheckout({id:'01996c00-0000-7000-8000-000000000001',email:'test@example.com',amount:49900,currency:'BRL',billingCycle:'ANNUAL'});
  const request=transport.mock.calls[0]!;expect(request[0]).toBe('https://api.mercadopago.com/preapproval');const body=JSON.parse(request[1]!.body as string);
  expect(body.status).toBe('pending');expect(body.auto_recurring).toEqual({frequency:12,frequency_type:'months',transaction_amount:499,currency_id:'BRL'});expect(JSON.stringify(body)).not.toMatch(/card|cvv/);
 });
 it('rejects unexpected checkout hosts and sanitizes provider failure',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({id:'123',init_point:'https://attacker.example/checkout'})));
  const provider=new MercadoPagoPaymentProvider(loadBillingConfig(),transport);
  await expect(provider.createCheckout({id:'01996c00-0000-7000-8000-000000000001',email:'test@example.com',amount:4990,currency:'BRL',billingCycle:'MONTHLY'})).rejects.toMatchObject({code:'PAYMENT_PROVIDER_UNAVAILABLE'});
  transport.mockRejectedValue(new Error('sensitive provider credentials'));await expect(provider.getSubscription('123')).rejects.toThrow('PAYMENT_PROVIDER_UNAVAILABLE');
 });
 it('requires secure payment/storage configuration and keeps billing disabled without secrets',()=>{
  expect(loadBillingConfig().BILLING_PROVIDER).toBe('disabled');expect(()=>loadBillingConfig({BILLING_PROVIDER:'mercadopago'})).toThrow();
  expect(()=>loadStorageConfig({STORAGE_PROVIDER:'s3',S3_BUCKET:'private',S3_REGION:'us-east-1',S3_ENDPOINT:'http://insecure.example'})).toThrow();
 });
 it('rejects public bucket ACLs and resource-policy Allow statements',async()=>{
  const client=new S3Client({region:'us-east-1'});const send=vi.spyOn(client,'send');
  send.mockResolvedValueOnce({Grants:[{Grantee:{Type:'Group'}}]} as never);await expect(new S3PrivateStorage(client,'test').assertPrivate()).rejects.toThrow();
  send.mockResolvedValueOnce({Grants:[]} as never).mockResolvedValueOnce({Policy:JSON.stringify({Statement:[{Effect:'Allow'}]})} as never);await expect(new S3PrivateStorage(client,'test').assertPrivate()).rejects.toThrow();
  send.mockResolvedValueOnce({Grants:[]} as never).mockRejectedValueOnce(Object.assign(new Error(),{name:'NoSuchBucketPolicy'}));await expect(new S3PrivateStorage(client,'test').assertPrivate()).resolves.toBeUndefined();client.destroy();
 });
});
