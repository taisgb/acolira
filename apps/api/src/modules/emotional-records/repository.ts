import type pg from 'pg';
import {synced,checkVersion,type Mutation} from '../../shared/sync.js';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { Envelope } from '../../infrastructure/crypto/service.js';
import type { Page,RecordCreate,RecordUpdate } from '../care/contracts.js';
import { AppError } from '../../shared/errors.js';
import { DEFAULT_ACTIVITY_TIME_ZONE } from '../care/home-focus-rules.js';
export type SharedRecordPage=Page & {from?:string;emotionId?:string};
export type OwnRecordFilters=Page & {from?:string;emotionId?:string;contextTag?:string;intensity?:number};
export type RecordRow={client_generated_id:string|null;version:number;deleted_at:Date|null;id:string;patient_id:string;emotion_id:string;emotion_variant_id:string|null;intensity:number;occurred_at:Date;context_encrypted:Envelope|null;context_tags:string[];context_analysis_allowed:boolean;created_at:Date;updated_at:Date};
const columns='client_generated_id,version,deleted_at,id,patient_id,emotion_id,emotion_variant_id,intensity,occurred_at,context_encrypted,context_tags,context_analysis_allowed,created_at,updated_at';
function catalogError(error:unknown):never {
  const detail=error as {code?:string;constraint?:string};
  if(detail.code==='23514' && detail.constraint==='record_emotion_available')throw new AppError('EMOTION_NOT_AVAILABLE',400);
  if((detail.code==='23514' && detail.constraint==='record_variant_available')||(detail.code==='23503' && detail.constraint==='record_variant_parent'))throw new AppError('INVALID_EMOTION_VARIANT',400);
  if(detail.code==='22023')throw new AppError('VALIDATION_ERROR',400);
  throw error;
}
export class RecordRepository {
  constructor(private readonly pool:pg.Pool,private readonly fallbackTimeZone:string=DEFAULT_ACTIVITY_TIME_ZONE) {}
  async create(identity:Identity,id:string,input:RecordCreate,encrypted:Envelope|null,crypto:CryptoService) {
    const payload={timeZone:input.timeZone,clientGeneratedId:input.clientGeneratedId??null,emotionId:input.emotionId.toLowerCase(),emotionVariantId:input.emotionVariantId?.toLowerCase()??null,intensity:input.intensity,occurredAt:new Date(input.occurredAt).toISOString(),context:input.context??null,contextTags:input.contextTags,contextAnalysisAllowed:true};
    return synced(this.pool,crypto,identity,{resource:'EMOTIONAL_RECORD',action:'CREATE',operationId:input.operationId,clientGeneratedId:input.clientGeneratedId,payload},async c=>{
      if(!(await c.query('SELECT id FROM app.emotions WHERE id=$1 AND is_active',[input.emotionId])).rowCount)throw new AppError('EMOTION_NOT_AVAILABLE',400);
      // Fuso em vigor na autoria: o informado pelo aparelho, senão o armazenado do paciente, senão o fallback. local_date é calculada pelo banco.
      const withZone=await this.hasTimeZoneColumn(c);
      const timeZone=withZone?(input.timeZone??(await c.query<{time_zone:string|null}>('SELECT time_zone FROM app.users WHERE id=$1',[identity.userId])).rows[0]?.time_zone??this.fallbackTimeZone):null;
      const row=(await c.query<RecordRow>(`INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at,context_encrypted,emotion_variant_id,client_generated_id,context_tags,context_analysis_allowed${withZone?',time_zone':''}) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10${withZone?',$11':''}) RETURNING ${columns}`,[id,identity.userId,input.emotionId,input.intensity,input.occurredAt,encrypted,input.emotionVariantId??null,input.clientGeneratedId??null,input.contextTags,true,...(withZone?[timeZone]:[])])).rows[0]!;
      return {id:row.id,value:row};
    },(c,id)=>this.current(c,identity,id)).catch(catalogError);
  }
  /** Compatível com implantação do código antes da migration 0066 (ou banco revertido): sem a coluna, grava como antes. */
  private async hasTimeZoneColumn(c:pg.PoolClient) {
    return (await c.query<{present:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='app.emotional_records'::regclass AND attname='time_zone' AND NOT attisdropped) AS present")).rows[0]?.present===true;
  }
  private async current(c:pg.PoolClient,identity:Identity,id:string,deleted=false) {
    const row=(await c.query<RecordRow>(`SELECT ${columns} FROM app.emotional_records WHERE id=$1 AND patient_id=$2 FOR UPDATE`,[id,identity.userId])).rows[0];
    if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);
    if(row.deleted_at&&!deleted)throw new AppError('RESOURCE_NO_LONGER_AVAILABLE',409);
    return row;
  }
  async own(identity:Identity,page:OwnRecordFilters,id:string|null=null) {
    return withIdentity(this.pool,identity,async c=>(await c.query<RecordRow>(
      `SELECT ${columns} FROM app.emotional_records
       WHERE patient_id=$1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR id=$2)
       AND ($5::timestamptz IS NULL OR occurred_at >= $5::timestamptz)
       AND ($6::uuid IS NULL OR emotion_id = $6::uuid)
       AND ($7::text IS NULL OR $7::text = ANY(context_tags))
       AND ($8::int IS NULL OR intensity = $8::int)
       ORDER BY occurred_at DESC,id DESC LIMIT $3 OFFSET $4`,
      [identity.userId,id,page.limit,page.offset,page.from??null,page.emotionId??null,page.contextTag??null,page.intensity??null]
    )).rows);
  }
  async shared(identity:Identity,patientId:string,page:SharedRecordPage,id:string|null=null) {
    return withIdentity(this.pool,identity,async c=>{
      // Explicit object authorization before retrieval/decryption, additionally enforced by RLS.
      const access=await c.query('SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2 AND status=$3 AND app.can_access_patient($2)',[identity.userId,patientId,'ACTIVE']);
      if(!access.rowCount) throw new AppError('RESOURCE_NOT_FOUND',404);
      return (await c.query<RecordRow>(`SELECT ${columns} FROM app.emotional_records e WHERE e.patient_id=$1 AND e.deleted_at IS NULL AND ($2::uuid IS NULL OR e.id=$2)
        AND EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=$3 AND r.patient_id=e.patient_id AND r.status='ACTIVE' AND e.occurred_at>=r.history_access_from)
        AND ($6::timestamptz IS NULL OR e.occurred_at >= $6::timestamptz)
        AND ($7::uuid IS NULL OR e.emotion_id=$7::uuid)
        ORDER BY e.occurred_at DESC,e.id DESC LIMIT $4 OFFSET $5`,
        [patientId,id,identity.userId,page.limit,page.offset,page.from??null,page.emotionId??null])).rows;
    });
  }
  async update(identity:Identity,id:string,input:RecordUpdate,encrypted:Envelope|null,crypto:CryptoService) {
    const {operationId,...patch}=input;
    return synced(this.pool,crypto,identity,{resource:'EMOTIONAL_RECORD',action:'UPDATE',operationId,payload:{id,...patch}},async c=>{
      const current=await this.current(c,identity,id);checkVersion(current,input);
      const row=(await c.query<RecordRow>(`UPDATE app.emotional_records SET emotion_id=COALESCE($3,emotion_id),
        emotion_variant_id=CASE WHEN $7 THEN $8::uuid WHEN $3::uuid IS NOT NULL AND $3<>emotion_id THEN NULL ELSE emotion_variant_id END,
        intensity=COALESCE($4,intensity),context_encrypted=CASE WHEN $5 THEN $6::jsonb ELSE context_encrypted END,context_tags=COALESCE($10::text[],context_tags),context_analysis_allowed=COALESCE($11::boolean,context_analysis_allowed)
        WHERE id=$1 AND patient_id=$2 AND version=$9 AND deleted_at IS NULL RETURNING ${columns}`,[id,identity.userId,input.emotionId??null,input.intensity??null,input.context!==undefined,encrypted,input.emotionVariantId!==undefined,input.emotionVariantId??null,current.version,input.contextTags??null,input.contextTags!==undefined?true:(input.contextAnalysisAllowed??null)])).rows[0]!;
      return {id,value:row};
    },(c,id)=>this.current(c,identity,id)).catch(catalogError);
  }
  async remove(identity:Identity,id:string,input:Mutation,crypto:CryptoService) {
    return synced(this.pool,crypto,identity,{resource:'EMOTIONAL_RECORD',action:'DELETE',operationId:input.operationId,payload:{id,expectedVersion:input.expectedVersion}},async c=>{
      const row=await this.current(c,identity,id,true);checkVersion(row,input,true);
      if(!row.deleted_at)await c.query('UPDATE app.emotional_records SET deleted_at=clock_timestamp() WHERE id=$1 AND patient_id=$2 AND version=$3',[id,identity.userId,row.version]);
      return {id,value:true};
    },async(c,id)=>{await this.current(c,identity,id,true);return true;});
  }
}
