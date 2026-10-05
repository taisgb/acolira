import type pg from 'pg';
import type {FastifyInstance} from 'fastify';
import {v7} from 'uuid';
import {startPollingWorker} from './loop.js';
export type WorkerName='PASSWORD_MAIL'|'ACCOUNT_MAIL'|'CARE_MAIL'|'BILLING_RECOVERY'|'STORAGE_CLEANUP';
export type WorkerOutcome='OK'|'IDLE'|'RETRY'|'REVIEW'|'ERROR';
export type WorkerDefinition={name:WorkerName;enabled:boolean;pollMs:number;run:()=>Promise<WorkerOutcome>};
export function cycleOutcome(result:string):WorkerOutcome {
 if(result==='EMPTY')return 'IDLE';
 if(['RETRY','PENDING'].includes(result))return 'RETRY';
 if(['REVIEW','FAILED'].includes(result))return 'REVIEW';
 return ['DONE','DELIVERED','DELETED','SKIPPED','EXPIRED','CANCELED'].includes(result)?'OK':'ERROR';
}
export class WorkerMonitor {
 readonly instanceId=v7();
 constructor(private readonly pool:pg.Pool){}
 async register(workers:readonly WorkerDefinition[]){
  if(new Set(workers.map(w=>w.name)).size!==workers.length)throw Error('Duplicate worker');
  for(const w of workers)await this.pool.query('SELECT care_api.register_worker($1,$2,$3,$4)',[this.instanceId,w.name,w.enabled,w.pollMs]);
 }
 async pulse(){await this.pool.query('SELECT care_api.pulse_workers($1)',[this.instanceId]);}
 async start(worker:WorkerName,cycle:string){await this.pool.query('SELECT care_api.start_worker_cycle($1,$2,$3)',[this.instanceId,worker,cycle]);}
 async finish(worker:WorkerName,cycle:string,outcome:WorkerOutcome){await this.pool.query('SELECT care_api.finish_worker_cycle($1,$2,$3,$4)',[this.instanceId,worker,cycle,outcome]);}
 async stop(){await this.pool.query('SELECT care_api.stop_workers($1)',[this.instanceId]);}
}
export function registerMonitoredWorkers(app:FastifyInstance,monitor:Pick<WorkerMonitor,'register'|'pulse'|'start'|'finish'|'stop'>,workers:readonly WorkerDefinition[]){
 const stops:(()=>Promise<void>)[]=[];let stopPulse:undefined|(()=>Promise<void>);
 const telemetryFailure=()=>app.log.warn({code:'WORKER_HEARTBEAT_WRITE_FAILED'},'worker telemetry unavailable');
 const observe=async(write:()=>Promise<void>)=>{try{await write();}catch{telemetryFailure();}};
 app.addHook('onReady',async()=>{await monitor.register(workers);});
 app.addHook('onListen',async()=>{
  stopPulse=startPollingWorker(()=>monitor.pulse(),15000,telemetryFailure);
  for(const worker of workers.filter(w=>w.enabled))stops.push(startPollingWorker(async()=>{
   const cycle=v7();await observe(()=>monitor.start(worker.name,cycle));
   let outcome:WorkerOutcome;
   try{outcome=await worker.run();}catch{outcome='ERROR';}
   await observe(()=>monitor.finish(worker.name,cycle,outcome));
   if(['RETRY','REVIEW','ERROR'].includes(outcome))app.log.warn({code:'WORKER_REQUIRES_ATTENTION',worker:worker.name,outcome},'background worker requires attention');
  },worker.pollMs,()=>app.log.warn({code:'WORKER_LOOP_FAILED',worker:worker.name},'background worker loop failed')));
 });
 app.addHook('preClose',async()=>{
  // Keep the process pulse alive while jobs drain; stop before closing the pool.
  await Promise.all(stops.map(stop=>stop()));await stopPulse?.();await observe(()=>monitor.stop());
 });
}
