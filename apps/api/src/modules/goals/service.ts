import type pg from 'pg';
import { v7 } from 'uuid';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors.js';
import { goalInput,goalStatus,goalView,goalObservation } from './contracts.js';
const row=z.object({id:z.uuid(),patient_id:z.uuid(),psychologist_id:z.uuid(),definition_encrypted:z.unknown(),status:z.string(),version:z.number(),created_at:z.string(),accepted_at:z.string().nullable(),observations:z.array(z.object({id:z.uuid(),value_encrypted:z.unknown(),created_at:z.string()}))});
export class GoalService {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService){}
 private allow(actor:Identity,role?:'PATIENT'|'PSYCHOLOGIST') {if((role && actor.role!==role)||!['PATIENT','PSYCHOLOGIST'].includes(actor.role))throw new AppError('ACCESS_DENIED',403);}
 private async call(actor:Identity,sql:string,args:unknown[]) {
  try{return await withIdentity(this.pool,actor,async c=>{await c.query("SET LOCAL statement_timeout='5s'");return (await c.query<{result:unknown}>(sql,args)).rows[0]?.result;});}
  catch(e){const code=(e as {code?:string}).code;if(code==='42501')throw new AppError('ACCESS_DENIED',403);if(code==='40001')throw new AppError('VERSION_CONFLICT',409);if(code==='22023')throw new AppError('VALIDATION_ERROR',400);throw e;}
 }
 async list(actor:Identity,patientId:string|null=null,exportAll=false){
  this.allow(actor,exportAll?'PATIENT':undefined);const rows=z.array(row).parse(await this.call(actor,exportAll?'SELECT care_api.export_care_goals() AS result':'SELECT care_api.list_care_goals($1) AS result',exportAll?[]:[patientId]));
  if(rows.length>10000||rows.some(r=>r.observations.length>10000))throw new AppError('EXPORT_TOO_LARGE',413);
  const result=[];
  for(const r of rows){
   const definition=goalInput.parse(JSON.parse(await this.crypto.decrypt(r.definition_encrypted,{resource:'care-goal',patientId:r.patient_id,id:r.id})));
   const observations=[];
   for(const o of r.observations){
    const value=goalObservation.parse(JSON.parse(await this.crypto.decrypt(o.value_encrypted,{resource:'care-goal-observation',patientId:r.patient_id,id:o.id})));
    observations.push({id:o.id,createdAt:new Date(o.created_at).toISOString(),value:value.value});
   }
   result.push(goalView.parse({...definition,id:r.id,patientId:r.patient_id,psychologistId:r.psychologist_id,status:r.status,version:r.version,createdAt:new Date(r.created_at).toISOString(),acceptedAt:r.accepted_at?new Date(r.accepted_at).toISOString():null,observations}));
  }
  return result;
 }
 async create(actor:Identity,patientId:string,input:z.infer<typeof goalInput>){
  this.allow(actor,'PSYCHOLOGIST');const id=v7(),definition=await this.crypto.encrypt(JSON.stringify(goalInput.parse(input)),{resource:'care-goal',patientId,id});
  if(await this.call(actor,'SELECT care_api.create_care_goal($1,$2,$3) AS result',[id,patientId,definition])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
  return {id};
 }
 async status(actor:Identity,id:string,input:z.infer<typeof goalStatus>){
  this.allow(actor);const valid=goalStatus.parse(input);
  if(await this.call(actor,'SELECT care_api.set_care_goal_status($1,$2,$3) AS result',[id,valid.expectedVersion,valid.status])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
 async observe(actor:Identity,goalId:string,input:z.infer<typeof goalObservation>){
  this.allow(actor,'PATIENT');const id=v7(),value=await this.crypto.encrypt(JSON.stringify(goalObservation.parse(input)),{resource:'care-goal-observation',patientId:actor.userId,id});
  if(await this.call(actor,'SELECT care_api.observe_care_goal($1,$2,$3) AS result',[id,goalId,value])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
  return {id};
 }
}
