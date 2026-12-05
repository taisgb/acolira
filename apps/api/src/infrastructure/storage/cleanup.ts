import type pg from 'pg';
import { v7 } from 'uuid';
import type { FastifyInstance } from 'fastify';
import { startPollingWorker } from '../jobs/loop.js';
import type { PrivateStorage } from './service.js';

export interface StorageInventory {
 listAudio(cursor?:string):Promise<{objects:{key:string;modified:Date}[];cursor?:string}>;
}
export class StorageCleanupWorker {
 private cursor:string|undefined;
 constructor(private readonly pool:pg.Pool,private readonly storage:PrivateStorage & StorageInventory,private readonly audioRetentionDays=30) {}
 /** Drops the DB reference of audio older than the retention window and queues the file for deletion. */
 async expireDueAudio() {
  const result=await this.pool.query<{expired:number}>('SELECT care_api.expire_due_audio($1,$2) AS expired',[this.audioRetentionDays,50]);
  return result.rows[0]?.expired??0;
 }
 async scanPage() {
  const page=await this.storage.listAudio(this.cursor);let staged=0;
  for(const object of page.objects) {
   const result=await this.pool.query<{staged:boolean}>('SELECT care_api.stage_storage_orphan($1,$2,$3) AS staged',[v7(),object.key,object.modified]);
   if(result.rows[0]?.staged)staged++;
  }
  // Advance only after the full page is checked. Restart safely scans from the start.
  this.cursor=page.cursor;return staged;
 }
 async deleteOne() {
  const claim=v7();
  const job=(await this.pool.query<{id:string;storage_key:string}>('SELECT * FROM care_api.claim_storage_cleanup($1)',[claim])).rows[0];
  if(!job)return 'EMPTY';
  let success=false;
  try {await this.storage.remove(job.storage_key);success=true;}catch {/* Never log provider errors, keys or signed URLs. */}
  return (await this.pool.query<{outcome:string}>('SELECT care_api.finish_storage_cleanup($1,$2,$3) AS outcome',[job.id,claim,success])).rows[0]!.outcome;
 }
}
export function registerStorageCleanup(app:FastifyInstance,worker:Pick<StorageCleanupWorker,'scanPage'|'deleteOne'>,pollMs:number) {
 let stop:undefined|(()=>Promise<void>);
 app.addHook('preClose',async()=>{await stop?.();});
 app.addHook('onListen',async()=>{stop=startPollingWorker(async()=>{
  // Listing failure must not starve already persisted jobs.
  try {const staged=await worker.scanPage();if(staged)app.log.info({code:'STORAGE_ORPHANS_STAGED',count:staged},'storage cleanup');}
  catch {app.log.warn({code:'STORAGE_SCAN_RETRY'},'storage scan requires retry');}
  const outcome=await worker.deleteOne();if(outcome!=='EMPTY')app.log.info({code:'STORAGE_CLEANUP',outcome},'storage cleanup');
 },pollMs,()=>app.log.warn({code:'STORAGE_CLEANUP_RETRY'},'storage cleanup requires retry'));});
}
