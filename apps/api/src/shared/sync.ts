import type pg from 'pg';
import { z } from 'zod';
import type { Identity } from '../security/authentication.js';
import type { CryptoService,Envelope } from '../infrastructure/crypto/service.js';
import { withIdentity } from '../infrastructure/database/transaction.js';
import { AppError } from './errors.js';
export const clientId=z.uuid().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i).transform(v=>v.toLowerCase());
export const mutationFields={operationId:clientId.optional(),expectedVersion:z.number().int().min(1).max(2147483646).optional()};
export const deleteQuery=z.strictObject({operationId:clientId.optional(),expectedVersion:z.coerce.number().int().min(1).max(2147483646).optional()});
export type Mutation={operationId?:string|undefined;expectedVersion?:number|undefined};
export type Creation={clientGeneratedId?:string|undefined;operationId?:string|undefined;authoredAt?:string|undefined};
export function canonical(value:unknown):string {
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b,'en')).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
 return JSON.stringify(value);
}
export function checkVersion(row:{version:number;client_generated_id:string|null;deleted_at:Date|null},input:Mutation,removing=false) {
 if(input.expectedVersion===undefined)throw new AppError('EXPECTED_VERSION_REQUIRED',400);
 if(row.deleted_at){if(removing&&(input.expectedVersion===undefined||input.expectedVersion===row.version-1))return;throw new AppError('RESOURCE_NO_LONGER_AVAILABLE',409);}
 if(input.expectedVersion!==undefined&&input.expectedVersion!==row.version)throw new AppError('VERSION_CONFLICT',409);
}
export function checkClientTime(value:string) {if(Date.parse(value)>Date.now()+300000||Date.parse(value)<Date.parse('0001-01-01T00:00:00Z'))throw new AppError('VALIDATION_ERROR',400);}
type Descriptor={resource:'EMOTIONAL_RECORD'|'SESSION_ITEM';action:'CREATE'|'UPDATE'|'DELETE';operationId?:string|undefined;clientGeneratedId?:string|undefined;payload:unknown};
type Receipt={dedupe_key:string;request_encrypted:Envelope;resource_id:string;resource_type:string;action:string};
// One mechanism shared by records, text and audio. Existing billing/tool idempotency
// is domain-specific; their tables do not accept clinical sync operations.
export async function synced<T>(pool:pg.Pool,crypto:CryptoService,actor:Identity,d:Descriptor,work:(c:pg.PoolClient)=>Promise<{id:string;value:T}>,replay:(c:pg.PoolClient,id:string)=>Promise<T>):Promise<T> {
 return withIdentity(pool,actor,async c=>{
  // Serialize this patient's mutations across processes, including legacy writes.
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,17))',[actor.userId]);
  const key=d.operationId?'operation:'+d.operationId:d.action==='CREATE'&&d.clientGeneratedId?'create:'+d.resource+':'+d.clientGeneratedId:null;
  const request=canonical({resource:d.resource,action:d.action,payload:d.payload});
  const binding=(id:string)=>({resource:'sync-operation' as const,patientId:actor.userId,id});
  let old:Receipt|undefined;
  if(key)old=(await c.query<Receipt>('SELECT * FROM app.sync_operations WHERE patient_id=$1 AND dedupe_key=$2',[actor.userId,key])).rows[0];
  if(!old&&d.action==='CREATE'&&d.clientGeneratedId)old=(await c.query<Receipt>("SELECT * FROM app.sync_operations WHERE patient_id=$1 AND resource_type=$2 AND action='CREATE' AND client_generated_id=$3 ORDER BY created_at LIMIT 1",[actor.userId,d.resource,d.clientGeneratedId])).rows[0];
  if(old&&await crypto.decrypt(old.request_encrypted,binding(old.dedupe_key))!==request)throw new AppError('IDEMPOTENCY_CONFLICT',409);
  const result=old?{id:old.resource_id,value:await replay(c,old.resource_id)}:await work(c);
  if(key&&old?.dedupe_key!==key)await c.query('INSERT INTO app.sync_operations(patient_id,dedupe_key,operation_id,resource_type,action,client_generated_id,resource_id,request_encrypted) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[actor.userId,key,d.operationId??null,d.resource,d.action,d.clientGeneratedId??null,result.id,await crypto.encrypt(request,binding(key))]);
  return result.value;
 });
}
