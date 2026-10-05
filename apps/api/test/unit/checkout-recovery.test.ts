import { describe,expect,it,vi } from 'vitest';
import { MercadoPagoPaymentProvider } from '../../src/infrastructure/payments/mercadopago.js';
import { loadBillingConfig } from '../../src/modules/billing/config.js';
const reference='01996c00-0000-7000-8000-000000000001';
const sub={id:'sub1',external_reference:reference,status:'pending',last_modified:'2026-09-28T12:00:00Z',collector_id:'123',payer_id:42,auto_recurring:{transaction_amount:49.9,currency_id:'BRL',frequency:1,frequency_type:'months'},init_point:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=sub1'};
const response=(v:unknown)=>new Response(JSON.stringify(v));
const config=loadBillingConfig({MP_COLLECTOR_ID:'123'});
describe('checkout recovery provider boundary',()=>{
 it('discovers by reference and verifies authoritative detail with GETs only',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(response({paging:{total:1,offset:0},results:[{id:'sub1',external_reference:reference}]})).mockResolvedValueOnce(response(sub));
  const result=await new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,null,'person@example.com');
  expect(result?.subscription.amount).toBe(4990);expect(result?.url).toBe(sub.init_point);expect(transport).toHaveBeenCalledTimes(2);
  expect(transport.mock.calls[0]![0]).toContain('/preapproval/search?payer_email=person%40example.com');for(const [,options] of transport.mock.calls)expect(options?.method).toBe('GET');
 });
 it('uses stored provider ID without searching and never offers a canceled checkout URL',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(response({...sub,status:'cancelled'}));
  const result=await new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,'sub1','person@example.com');expect(result?.url).toBeNull();expect(transport).toHaveBeenCalledTimes(1);expect(transport.mock.calls[0]![0]).toBe('https://api.mercadopago.com/preapproval/sub1');
 });
 it.each([{paging:{total:0,offset:0},results:[]},{paging:{total:1,offset:0},results:[{id:'foreign',external_reference:'other'}]}])('returns unresolved for no exact match',async body=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(response(body));expect(await new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,null,'person@example.com')).toBeNull();expect(transport).toHaveBeenCalledTimes(1);
 });
 it.each([{paging:{total:2,offset:0},results:[{id:'a',external_reference:reference},{id:'b',external_reference:reference}]},{paging:{total:21,offset:0},results:[{id:'a',external_reference:reference}]},{results:[]}])('rejects ambiguous, incomplete or malformed search results',async body=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(response(body));await expect(new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,null,'person@example.com')).rejects.toThrow();expect(transport).toHaveBeenCalledTimes(1);
 });
 it.each([{collector_id:'other'},{external_reference:'01996c00-0000-7000-8000-000000000002'},{id:'other'},{init_point:'https://evil.example/checkout'},{init_point:sub.init_point.replace('sub1','other')},{init_point:null}])('rejects foreign ownership and unsafe or missing checkout URLs',async change=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(response({...sub,...change}));await expect(new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,'sub1','person@example.com')).rejects.toMatchObject({code:'PAYMENT_PROVIDER_UNAVAILABLE'});
 });
 it('sanitizes transport failures',async()=>{
  const transport=vi.fn<typeof fetch>().mockRejectedValue(new Error('secret provider payload'));await expect(new MercadoPagoPaymentProvider(config,transport).recoverCheckout(reference,'sub1','person@example.com')).rejects.toThrow('PAYMENT_PROVIDER_UNAVAILABLE');
 });
});
