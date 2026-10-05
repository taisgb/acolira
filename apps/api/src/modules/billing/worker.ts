import type { FastifyInstance } from 'fastify';
import { startPollingWorker } from '../../infrastructure/jobs/loop.js';
import type pg from 'pg';
import { v7 } from 'uuid';
import { AppError } from '../../shared/errors.js';
import type { BillingService } from './service.js';
export type RecoveryOutcome='EMPTY'|'DONE'|'RETRY'|'REVIEW'|'SKIPPED';
/** No HTTP entrypoint and no untrusted job payload; identity comes from the DB. */
export class BillingRecoveryWorker {
  constructor(private readonly pool:pg.Pool,private readonly billing:Pick<BillingService,'reconcileCheckout'>) {}
  async runOne():Promise<RecoveryOutcome> {
    const claim=v7();
    const job=(await this.pool.query<{checkout_id:string;psychologist_id:string}>('SELECT * FROM billing_api.claim_checkout_recovery($1)',[claim])).rows[0];
    if(!job)return 'EMPTY';
    let success=false,code='INTERNAL_RETRY';
    try {
      await this.billing.reconcileCheckout({userId:job.psychologist_id,role:'PSYCHOLOGIST'},job.checkout_id);
      success=true;
    } catch(error) {
      if(error instanceof AppError)code=error.code==='PAYMENT_PROVIDER_UNAVAILABLE'?'PROVIDER_UNAVAILABLE':'RECONCILIATION_REQUIRED';
    }
    // A DB outage leaves the lease to expire; never acknowledge an unpersisted outcome.
    const result=(await this.pool.query<{result:'DONE'|'PENDING'|'REVIEW'|'SKIPPED'}>('SELECT billing_api.finish_checkout_recovery($1,$2,$3,$4) AS result',[job.checkout_id,claim,success,success?null:code])).rows[0]!.result;
    return result==='PENDING'?'RETRY':result;
  }
}

export function registerBillingRecovery(app:FastifyInstance,worker:Pick<BillingRecoveryWorker,'runOne'>,pollMs:number) {
  let stop:undefined|(()=>Promise<void>);
  app.addHook('preClose',async()=>{await stop?.();});
  app.addHook('onListen',async()=>{
    stop=startPollingWorker(async()=>{
      const outcome=await worker.runOne();
      if(outcome!=='EMPTY')app.log.info({code:'BILLING_RECOVERY',outcome},'billing background recovery');
    },pollMs,()=>app.log.warn({code:'BILLING_RECOVERY_RETRY'},'billing recovery worker requires retry'));
  });
}
