import type pg from 'pg';
import type { CryptoService,Envelope } from '../../infrastructure/crypto/service.js';
import type { ExpoPushProvider,PushResult } from './provider.js';
type Job={id:string;user_id:string;installation_id:string;token_encrypted:Envelope;ticket:string|null};
export class PushWorker {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly provider:Pick<ExpoPushProvider,'send'|'receipt'>,private readonly audience:'PATIENT'|'PSYCHOLOGIST'='PATIENT'){}
 async assertReady(){const r=await this.pool.query<{ready:boolean}>(this.audience==='PATIENT'?'SELECT auth_api.assert_push_delivery_ready() AS ready':'SELECT auth_api.assert_professional_push_ready() AS ready');if(r.rows[0]?.ready!==true)throw new Error('PUSH_DELIVERY_NOT_READY');}
 async runOne(){
  const client=await this.pool.connect();
  try {
   await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='10s'");await client.query("SET LOCAL idle_in_transaction_session_timeout='20s'");
   const job=(await client.query<Job>(this.audience==='PATIENT'?'SELECT * FROM auth_api.claim_push_notification()':'SELECT * FROM auth_api.claim_professional_push_notification()')).rows[0];
   if(!job){await client.query('COMMIT');return 'IDLE';}
   let result:PushResult;
   try {
    if(job.ticket)result=await this.provider.receipt(job.ticket);
    else {const token=await this.crypto.decrypt(job.token_encrypted,{resource:'push-token',patientId:job.user_id,id:job.installation_id});result=this.audience==='PATIENT'?await this.provider.send(token):await this.provider.send(token,'PSYCHOLOGIST');}
   }catch{result={status:'FAILED'};}
   await client.query(this.audience==='PATIENT'?'SELECT auth_api.finish_push_notification($1,$2,$3)':'SELECT auth_api.finish_professional_push_notification($1,$2,$3)',[job.id,result.status,result.status==='TICKET'?result.ticket:null]);
   await client.query('COMMIT');return result.status==='RETRY'?'RETRY':result.status==='FAILED'?'REVIEW':'OK';
  }catch{await client.query('ROLLBACK').catch(()=>undefined);throw new Error('PUSH_DELIVERY_CYCLE_FAILED');}finally{client.release();}
 }
}
