import {describe,it,expect,vi} from 'vitest';
import {ExpoPushProvider} from '../../src/modules/notifications/provider.js';
import {loadPushConfig} from '../../src/modules/notifications/config.js';
const token='ExpoPushToken['+'A'.repeat(44)+']';
const response=(data:unknown)=>new Response(JSON.stringify({data}),{status:200});
describe('generic private push',()=>{
 it('requires deliberate server enablement and a secret',()=>{
  expect(loadPushConfig({}).enabled).toBe(false);
  expect(()=>loadPushConfig({ACOLIRA_PUSH_ENABLED:'true'})).toThrow();
  expect(loadPushConfig({ACOLIRA_PUSH_ENABLED:'true',EXPO_ACCESS_TOKEN:'a'.repeat(32)}).enabled).toBe(true);
 });
 it('sends only fixed generic content to the fixed HTTPS provider',async()=>{
  const transport=vi.fn(async()=>response({status:'ok',id:'ticket'}));
  const result=await new ExpoPushProvider('secret',transport).send(token);
  expect(result).toEqual({status:'TICKET',ticket:'ticket'});
  const [url,init]=transport.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://exp.host/--/api/v2/push/send');expect(init.redirect).toBe('error');
  expect(JSON.parse(String(init.body))).toEqual({to:token,title:'Acolira',body:'Há uma atualização no seu espaço. Abra o Acolira para conferir.',data:{url:'/(patient)/(tabs)'},channelId:'acolira-general',ttl:3600,sound:null});
 });
 it('uses a fixed professional home route and requires a separate opt-in flag',async()=>{
  expect(loadPushConfig({}).professionalEnabled).toBe(false);
  expect(()=>loadPushConfig({ACOLIRA_PROFESSIONAL_PUSH_ENABLED:'true'})).toThrow();
  const transport=vi.fn(async()=>response({status:'ok',id:'receipt'}));
  await new ExpoPushProvider('secret',transport).send(token,'PSYCHOLOGIST');
  const [,init]=transport.mock.calls[0] as unknown as [string,RequestInit];
  expect(JSON.parse(String(init.body)).data).toEqual({url:'/(psychologist)/(tabs)'});
 });
 it('does not call provider with malformed device tokens',async()=>{
  const transport=vi.fn();expect(await new ExpoPushProvider('secret',transport).send('invalid')).toEqual({status:'INVALID_DEVICE'});expect(transport).not.toHaveBeenCalled();
 });
 it.each([['DeviceNotRegistered','INVALID_DEVICE'],['MessageRateExceeded','RETRY'],['InvalidCredentials','FAILED']])('classifies %s without returning provider detail',async(error,status)=>{
  const transport=vi.fn(async()=>response({status:'error',message:token,details:{error}}));
  expect(await new ExpoPushProvider('secret',transport).send(token)).toEqual({status});
 });
 it('handles receipts and missing receipts without sending again',async()=>{
  const transport=vi.fn(async()=>response({ticket:{status:'error',details:{error:'DeviceNotRegistered'}}}));
  expect(await new ExpoPushProvider('secret',transport).receipt('ticket')).toEqual({status:'INVALID_DEVICE'});
  expect(await new ExpoPushProvider('secret',async()=>response({})).receipt('ticket')).toEqual({status:'RETRY'});
 });
 it('sanitizes network errors and retries malformed responses',async()=>{
  expect(await new ExpoPushProvider('secret',async()=>{throw Error(token);}).send(token)).toEqual({status:'RETRY'});
  expect(await new ExpoPushProvider('secret',async()=>response({status:'ok'})).send(token)).toEqual({status:'RETRY'});
 });
});
