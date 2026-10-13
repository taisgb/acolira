import type pg from 'pg';
import {withIdentity} from '../../infrastructure/database/transaction.js';
import type {Identity} from '../../security/authentication.js';
import {AppError} from '../../shared/errors.js';
import type {Envelope} from '../../infrastructure/crypto/service.js';
import {definitionSchema} from './definition.js';
export type AssignmentRow={id:string;patient_id:string;psychologist_id:string;relationship_id:string;tool_version_id:string;custom_instruction_encrypted:Envelope|null;config_encrypted:Envelope;available_from:Date;available_until:Date|null;allow_reuse:boolean;status:'ACTIVE'|'COMPLETED'|'CANCELLED'|'EXPIRED';created_at:Date;updated_at:Date;request_encrypted:Envelope};
export type SessionRow={id:string;patient_id:string;assignment_id:string|null;tool_version_id:string;source_emotional_record_id:string|null;artifact_version_id:string|null;config_snapshot_encrypted:Envelope;draft_encrypted:Envelope|null;status:'IN_PROGRESS'|'COMPLETED'|'ABANDONED';phase:string;revision:number;started_at:Date;last_saved_at:Date;completed_at:Date|null;request_encrypted:Envelope};
export type AnswerRow={id:string;session_id:string;step_id:string;key:string;value_encrypted:Envelope};
export class ToolRepository {
 constructor(private readonly pool:pg.Pool){}
 async transaction<T>(identity:Identity,fn:(client:pg.PoolClient)=>Promise<T>):Promise<T>{
  return withIdentity(this.pool,identity,async c=>{await c.query("SET LOCAL statement_timeout='5s'");return fn(c);}).catch((error:unknown)=>{
   const code=(error as {code?:string}).code;
   if(code==='42501')throw new AppError('RESOURCE_NOT_FOUND',404);
   if(code==='23505'||code==='23514')throw new AppError('TOOL_STATE_CONFLICT',409);
   if(code==='23503')throw new AppError('INVALID_TOOL_REFERENCE',400);
   if(code==='57014')throw new AppError('TOOL_TIMEOUT',503);
   throw error;
  });
 }
 async version(c:pg.PoolClient,id:string){
  const r=(await c.query<{id:string;tool_id:string;status:string;definition:unknown}>('SELECT id,tool_id,status,definition FROM app.tool_versions WHERE id=$1',[id])).rows[0];
  if(!r)throw new AppError('RESOURCE_NOT_FOUND',404);return {...r,definition:definitionSchema.parse(r.definition)};
 }
 async session(c:pg.PoolClient,id:string,lock=false){
  if(lock)await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id+':session']);
  const row=(await c.query<SessionRow>('SELECT * FROM app.tool_sessions WHERE id=$1',[id])).rows[0];
  if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;
 }
 async assignment(c:pg.PoolClient,id:string,lock=false){
  const row=(await c.query<AssignmentRow>('SELECT * FROM app.patient_tool_assignments WHERE id=$1'+(lock?' FOR UPDATE':''),[id])).rows[0];
  if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;
 }
 async answers(c:pg.PoolClient,id:string){return (await c.query<AnswerRow>('SELECT a.*,s.key FROM app.tool_answers a JOIN app.tool_steps s ON s.id=a.step_id WHERE a.session_id=$1 ORDER BY s.display_order',[id])).rows;}
 async emotions(c:pg.PoolClient){return new Set((await c.query<{id:string}>('SELECT id FROM app.emotions WHERE is_active')).rows.map(r=>r.id));}
}

