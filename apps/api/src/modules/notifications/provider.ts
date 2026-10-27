import { z } from 'zod';
import { expoPushToken } from '../push-devices/contracts.js';
export type PushResult={status:'TICKET';ticket:string}|{status:'DELIVERED'|'RETRY'|'INVALID_DEVICE'|'FAILED'};
const result=z.object({status:z.enum(['ok','error']),id:z.string().max(256).optional(),details:z.object({error:z.string().max(80).optional()}).optional()});
export class ExpoPushProvider {
 constructor(private readonly accessToken:string,private readonly transport:typeof fetch=fetch){}
 private async post(endpoint:'send'|'getReceipts',body:unknown):Promise<unknown>{
  const r=await this.transport('https://exp.host/--/api/v2/push/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.accessToken},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw new Error('PUSH_PROVIDER_UNAVAILABLE');
  return r.json();
 }
 private classify(value:z.infer<typeof result>):PushResult {
  if(value.status==='ok')return {status:'DELIVERED'};
  if(value.details?.error==='DeviceNotRegistered')return {status:'INVALID_DEVICE'};
  if(value.details?.error==='MessageRateExceeded')return {status:'RETRY'};
  return {status:'FAILED'};
 }
 async send(token:string,role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<PushResult>{
  if(!expoPushToken.safeParse(token).success)return {status:'INVALID_DEVICE'};
  try {
   // Fixed content: no clinical values, identifiers, invitation tokens or external links.
   const response=z.object({data:result}).parse(await this.post('send',{to:token,title:'Acolira',body:'Há uma atualização no seu espaço. Abra o Acolira para conferir.',data:{url:role==='PSYCHOLOGIST'?'/(psychologist)/(tabs)':'/(patient)/(tabs)'},channelId:'acolira-general',ttl:3600,sound:null}));
   if(response.data.status==='ok')return response.data.id?{status:'TICKET',ticket:response.data.id}:{status:'RETRY'};
   return this.classify(response.data);
  }catch{return {status:'RETRY'};}
 }
 async receipt(ticket:string):Promise<PushResult>{
  try {const response=z.object({data:z.record(z.string(),result)}).parse(await this.post('getReceipts',{ids:[ticket]}));const item=response.data[ticket];return item?this.classify(item):{status:'RETRY'};}catch{return {status:'RETRY'};}
 }
}
