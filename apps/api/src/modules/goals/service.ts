import type pg from 'pg';
import { v7 } from 'uuid';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors.js';
import { calendarDay,DEFAULT_ACTIVITY_TIME_ZONE,isValidTimeZone } from '../care/home-focus-rules.js';
import { goalInput,goalStatus,goalView,goalObservation,goalMeasurementObservation,goalCheckin,completesOneTimeAction,goalUpdate } from './contracts.js';
const row=z.object({id:z.uuid(),patient_id:z.uuid(),psychologist_id:z.uuid(),definition_encrypted:z.unknown(),status:z.string(),version:z.number(),created_at:z.string(),accepted_at:z.string().nullable(),observations:z.array(z.object({id:z.uuid(),value_encrypted:z.unknown(),created_at:z.string()}))});
export class GoalService {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly fallbackTimeZone:string=DEFAULT_ACTIVITY_TIME_ZONE){}
 private allow(actor:Identity,role?:'PATIENT'|'PSYCHOLOGIST') {if((role && actor.role!==role)||!['PATIENT','PSYCHOLOGIST'].includes(actor.role))throw new AppError('ACCESS_DENIED',403);}
 private mapDatabaseError(e:unknown){const code=(e as {code?:string}).code;if(code==='42501')return new AppError('ACCESS_DENIED',403);if(code==='40001'||code==='23505')return new AppError('VERSION_CONFLICT',409);if(code==='22023')return new AppError('VALIDATION_ERROR',400);return e;}
 private async call(actor:Identity,sql:string,args:unknown[]) {
  try{return await withIdentity(this.pool,actor,async c=>{await c.query("SET LOCAL statement_timeout='5s'");return (await c.query<{result:unknown}>(sql,args)).rows[0]?.result;});}
  catch(e){throw this.mapDatabaseError(e);}
 }
 /** DB-006: busca direta por id (sem a janela de 100 metas de list). Autorizacao integral na funcao SQL. */
 async getById(actor:Identity,patientId:string|null,goalId:string){
  this.allow(actor);
  return (await this.materialize(await this.call(actor,'SELECT care_api.get_care_goal($1,$2) AS result',[patientId,goalId])))[0];
 }
 async list(actor:Identity,patientId:string|null=null,exportAll=false){
  this.allow(actor,exportAll?'PATIENT':undefined);
  return this.materialize(await this.call(actor,exportAll?'SELECT care_api.export_care_goals() AS result':'SELECT care_api.list_care_goals($1) AS result',exportAll?[]:[patientId]));
 }
 /**
  * DB-005: leitura de exportacao feita no MESMO cliente transacional (REPEATABLE READ) da exportacao.
  * Nao abre segunda conexao do pool (evita esgotar o pool com exportacoes simultaneas) e mantem
  * metas e demais conjuntos no mesmo snapshot. A funcao SQL continua validando o ator.
  */
 async exportAllIn(actor:Identity,client:Pick<pg.PoolClient,'query'>){
  this.allow(actor,'PATIENT');
  try{return await this.materialize((await client.query<{result:unknown}>('SELECT care_api.export_care_goals() AS result')).rows[0]?.result);}
  catch(e){throw this.mapDatabaseError(e);}
 }
 private async materialize(raw:unknown){
  const rows=z.array(row).parse(raw);
  if(rows.length>10000||rows.some(r=>r.observations.length>10000))throw new AppError('EXPORT_TOO_LARGE',413);
  const result=[];
  for(const r of rows){
   const definition=goalInput.parse(JSON.parse(await this.crypto.decrypt(r.definition_encrypted,{resource:'care-goal',patientId:r.patient_id,id:r.id})));
   const observations=[];
   for(const o of r.observations){
    const value=goalObservation.parse(JSON.parse(await this.crypto.decrypt(o.value_encrypted,{resource:'care-goal-observation',patientId:r.patient_id,id:o.id})));
    observations.push({id:o.id,createdAt:new Date(o.created_at).toISOString(),...value});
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
 async update(actor:Identity,patientId:string,id:string,input:z.infer<typeof goalUpdate>){
  this.allow(actor,'PSYCHOLOGIST');
  const valid=goalUpdate.parse(input);
  const current=await this.getById(actor,patientId,id);
  if(!current || !['PROPOSED','ACTIVE'].includes(current.status))throw new AppError('RESOURCE_NOT_FOUND',404);
  if(current.version!==valid.expectedVersion)throw new AppError('VERSION_CONFLICT',409);
  // Once accepted, preserve the meaning of existing observations and consent.
  if(current.status==='ACTIVE' && (
   (current.trackingType??'QUANTITATIVE')!==(valid.trackingType??'QUANTITATIVE') ||
   current.measurement!==valid.measurement || current.unit!==valid.unit ||
   current.baseline!==valid.baseline || current.target!==valid.target ||
   (current.frequencyTarget??null)!==(valid.frequencyTarget??null)
  ))throw new AppError('VALIDATION_ERROR',400);
  const {expectedVersion,...fields}=valid;
  const definition=await this.crypto.encrypt(JSON.stringify(goalInput.parse(fields)),{resource:'care-goal',patientId,id});
  if(await this.call(actor,'SELECT care_api.update_care_goal($1,$2,$3,$4) AS result',[id,patientId,expectedVersion,definition])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
 async status(actor:Identity,id:string,input:z.infer<typeof goalStatus>){
  this.allow(actor);const valid=goalStatus.parse(input);
  if(await this.call(actor,'SELECT care_api.set_care_goal_status($1,$2,$3) AS result',[id,valid.expectedVersion,valid.status])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
 async observe(actor:Identity,goalId:string,input:z.infer<typeof goalMeasurementObservation>){
  this.allow(actor,'PATIENT');
  const valid=goalMeasurementObservation.parse(input);
  // Check the mode against the authenticated patient's goal, before encrypting.
  // list() is access-checked in care_api, including patient ownership.
  const selected=await this.getById(actor,null,goalId);
  if(!selected || selected.status!=='ACTIVE')throw new AppError('RESOURCE_NOT_FOUND',404);
  const mode=selected.trackingType??'QUANTITATIVE';
  if (!['QUALITATIVE','QUANTITATIVE'].includes(mode) || (mode==='QUALITATIVE') !== ('kind' in valid))throw new AppError('VALIDATION_ERROR',400);
  const id=v7(),value=await this.crypto.encrypt(JSON.stringify(valid),{resource:'care-goal-observation',patientId:actor.userId,id});
  // Revalidates actor, active relationship, goal status, entitlement and rate limit
  // within the DB transaction. Never bypass this stored procedure.
  if(await this.call(actor,'SELECT care_api.observe_care_goal($1,$2,$3) AS result',[id,goalId,value])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
  return {id};
 }
 /** One dated check-in per goal/day. PostgreSQL locks the goal and enforces uniqueness. */
 async checkin(actor:Identity,goalId:string,input:z.infer<typeof goalCheckin>){
  this.allow(actor,'PATIENT');
  const valid=goalCheckin.parse(input);
  // C3/R4: o fuso ARMAZENADO do paciente prevalece; sem ele, o do corpo (validado); sem os dois, o fallback.
  const stored=await this.call(actor,'SELECT care_api.own_time_zone() AS result',[]);
  const zone=typeof stored==='string'&&stored?stored:valid.timeZone??this.fallbackTimeZone;
  if(!isValidTimeZone(zone))throw new AppError('VALIDATION_ERROR',400);
  const currentDate=calendarDay(Date.now(),zone);
  const delta=Math.round((Date.parse(`${currentDate}T00:00:00Z`)-Date.parse(`${valid.date}T00:00:00Z`))/86400000);
  if (!Number.isInteger(delta)||delta<0||delta>7)throw new AppError('VALIDATION_ERROR',400);
  const visible=await this.list(actor);
  const goal=visible.find(item=>item.id===goalId);
  const legacyDays=(goal?.trackingType??'QUANTITATIVE')==='QUANTITATIVE' && /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(goal?.unit.trim()??'') && goal?.target!=null && goal.target>=1 && goal.target<=7;
  if (!goal || goal.status!=='ACTIVE' || !(['FREQUENCY','ACTION','BEHAVIORAL'].includes(goal.trackingType??'') || legacyDays))throw new AppError('RESOURCE_NOT_FOUND',404);
  if (goal.trackingType==='ACTION' && goal.observations.some(o=>'kind' in o && o.kind==='CHECKIN' && o.outcome==='DONE'))throw new AppError('VERSION_CONFLICT',409);
  const id=v7();
  const value=await this.crypto.encrypt(JSON.stringify({kind:'CHECKIN',date:valid.date,outcome:valid.outcome,note:valid.note??null}),{resource:'care-goal-observation',patientId:actor.userId,id});
  // Em ACTION, registrar DONE e encerrar a meta deve ser uma operação atômica.
  // A flag é derivada da definição de meta já validada/descriptografada no servidor.
  const finishAction=completesOneTimeAction(goal.trackingType,valid.outcome);
  if (await this.call(actor,'SELECT care_api.checkin_care_goal($1,$2,$3,$4,$5) AS result',[id,goalId,valid.date,value,finishAction])!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
  return {id};
 }

}
