import type pg from 'pg';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors.js';
import { DEFAULT_ACTIVITY_TIME_ZONE } from '../care/home-focus-rules.js';
const group=z.strictObject({day:z.iso.date(),hour:z.number().int().min(0).max(23).optional(),contextTags:z.array(z.string()).optional(),emotionId:z.uuid(),emotionVariantId:z.uuid().nullable(),variantCode:z.string().nullable(),variantName:z.string().nullable(),valence:z.enum(['POSITIVE','NEGATIVE']).nullable(),code:z.string().nullable(),name:z.string().nullable(),count:z.number().int().positive(),sum:z.number(),sumSquares:z.number(),intensityCounts:z.array(z.number().int().nonnegative()).length(5).optional(),lastAt:z.string()});
export type AggregateGroup=z.infer<typeof group>;
const resultSchema=z.object({access:z.boolean(),advanced:z.boolean(),pdf:z.boolean(),premium:z.boolean(),patientName:z.string().nullable(),professionalName:z.string().nullable(),relationshipId:z.uuid().nullable(),historyFrom:z.string().nullable(),audited:z.boolean().nullable(),activities:z.array(z.strictObject({status:z.string(),count:z.number().int().nonnegative()})),groups:z.array(group)});
export class AnalyticsRepository {
 constructor(private readonly pool:pg.Pool,private readonly fallbackTimeZone:string=DEFAULT_ACTIVITY_TIME_ZONE){}
 /**
  * Fusos de cálculo (uso interno, nunca serializados na resposta): o do paciente (R1) e o da própria
  * psicóloga (R2), cada um armazenado ou, na falta, o fallback. Sem acesso ao paciente, usa o fallback e a
  * consulta de agregação decide o erro.
  */
 async timeZones(identity:Identity,patientId:string){
  return withIdentity(this.pool,identity,async client=>{
   const row=(await client.query<{patient:string|null;own:string|null}>('SELECT care_api.patient_time_zone($1) AS patient,care_api.own_time_zone() AS own',[patientId])).rows[0];
   return {patient:row?.patient??this.fallbackTimeZone,professional:row?.own??this.fallbackTimeZone};
  });
 }
 /** from/to: datas locais (YYYY-MM-DD) do paciente, to exclusivo; timeZone só converte limites de janela de atividades. */
 async aggregate(identity:Identity,patientId:string,from:string,to:string,advanced:boolean,report=false,emotionId:string|null=null,currentFrom=from,overview=false,timeZone:string=this.fallbackTimeZone){
  return withIdentity(this.pool,identity,async client=>{
   await client.query("SET LOCAL statement_timeout='5s'");
   await client.query("SET LOCAL TIME ZONE 'UTC'");
   // Scope, entitlements, RLS-protected records and audit share one statement snapshot.
   // Only numeric aggregates cross this boundary; no encrypted context, notes or audio are read.
   const result=(await client.query<{result:unknown}>(`WITH permissions AS MATERIALIZED (
    SELECT app.psychologist_has_access($1) AS access,billing_api.has_feature($1,'ADVANCED_ANALYTICS') AS advanced,billing_api.has_feature($1,'PDF_REPORTS') AS pdf,billing_api.has_feature($1,'ADVANCED_REPORTS') AS premium
   ), scope AS MATERIALIZED (
    SELECT r.id,r.history_access_from FROM app.psychologist_patient_relationships r,permissions p
    WHERE r.psychologist_id=$1 AND r.patient_id=$2 AND r.status='ACTIVE' AND p.access
      AND app.can_access_patient($2) AND (p.advanced OR $9::boolean) AND (NOT $5::boolean OR p.premium) AND (NOT $6::boolean OR p.pdf)
   ), grouped AS (
    SELECT r.day,r.emotion_id,r.emotion_variant_id,r.hour,r.context_tags,count(*)::integer AS count,
     sum(r.intensity)::double precision AS sum,sum(r.intensity::integer*r.intensity)::double precision AS sum_squares,ARRAY[count(*) FILTER (WHERE r.intensity=1)::integer,count(*) FILTER (WHERE r.intensity=2)::integer,count(*) FILTER (WHERE r.intensity=3)::integer,count(*) FILTER (WHERE r.intensity=4)::integer,count(*) FILTER (WHERE r.intensity=5)::integer] AS intensity_counts,max(r.occurred_at) AS last_at
    FROM (
     -- R1: dia local gravado no registro (local_date) ou, em registros antigos, o dia no fuso de fallback;
     -- a hora usa o fuso gravado no próprio registro (ou o fallback). Nada é reescrito.
     SELECT COALESCE(e.local_date,(e.occurred_at AT TIME ZONE $10::text)::date) AS day,e.emotion_id,e.emotion_variant_id,
      extract(hour FROM e.occurred_at AT TIME ZONE COALESCE(e.time_zone,$10::text))::integer AS hour,
      CASE WHEN e.context_analysis_allowed THEN e.context_tags ELSE ARRAY[]::text[] END AS context_tags,e.intensity,e.occurred_at
     FROM app.emotional_records e JOIN scope s ON e.occurred_at>=s.history_access_from
     WHERE e.patient_id=$2 AND e.deleted_at IS NULL
      AND e.occurred_at>=$3::date::timestamptz-interval '2 days' AND e.occurred_at<$4::date::timestamptz+interval '2 days'
      AND ($7::uuid IS NULL OR e.emotion_id=$7)
    ) r
    WHERE r.day>=$3::date AND r.day<$4::date
    GROUP BY r.day,r.emotion_id,r.emotion_variant_id,r.hour,r.context_tags
   ) SELECT jsonb_build_object('access',p.access,'advanced',p.advanced,'pdf',p.pdf,'premium',p.premium,'relationshipId',s.id,'historyFrom',s.history_access_from,
     'patientName',CASE WHEN $6::boolean AND s.id IS NOT NULL THEN (SELECT display_name FROM care_api.patient_summary($2)) ELSE NULL END,
     'professionalName',CASE WHEN $6::boolean AND s.id IS NOT NULL THEN (SELECT display_name FROM app.users WHERE id=$1) ELSE NULL END,
     'audited',CASE WHEN s.id IS NOT NULL THEN CASE WHEN $6::boolean THEN care_api.audit_report($2) ELSE care_api.audit_analytics($2,$5) END ELSE NULL END,
     'activities',CASE WHEN p.premium AND s.id IS NOT NULL THEN COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
       SELECT ts.status,count(*)::integer AS count FROM app.tool_sessions ts JOIN app.patient_tool_assignments a ON a.id=ts.assignment_id
       WHERE a.relationship_id=s.id AND a.psychologist_id=$1 AND ts.patient_id=$2 AND ts.started_at>=s.history_access_from AND ts.started_at>=($8::date)::timestamp AT TIME ZONE $11::text AND ts.started_at<($4::date)::timestamp AT TIME ZONE $11::text
       GROUP BY ts.status ORDER BY ts.status) t),'[]'::jsonb) ELSE '[]'::jsonb END,
     'groups',COALESCE((SELECT jsonb_agg(jsonb_build_object('day',g.day,'hour',g.hour,'contextTags',g.context_tags,'emotionId',g.emotion_id,'code',em.code,'name',em.name,'valence',em.valence,'emotionVariantId',g.emotion_variant_id,'variantCode',ev.code,'variantName',ev.name,'count',g.count,'sum',g.sum,'sumSquares',g.sum_squares,'intensityCounts',g.intensity_counts,'lastAt',g.last_at) ORDER BY g.day,g.emotion_id,g.emotion_variant_id)
       FROM grouped g LEFT JOIN app.emotions em ON em.id=g.emotion_id LEFT JOIN app.emotion_variants ev ON ev.id=g.emotion_variant_id AND ev.emotion_id=g.emotion_id),'[]'::jsonb)) AS result
    FROM permissions p LEFT JOIN scope s ON true`,[identity.userId,patientId,from,to,advanced,report,emotionId,currentFrom,overview && !advanced && !report,this.fallbackTimeZone,timeZone])).rows[0];
   const parsed=resultSchema.parse(result?.result);
   if(!parsed.access)throw new AppError('SUBSCRIPTION_INACTIVE',403);
   if((!overview&&!parsed.advanced) || (advanced&&!parsed.premium))throw new AppError('FEATURE_NOT_AVAILABLE',403);
   if((report&&!parsed.pdf))throw new AppError('FEATURE_NOT_AVAILABLE',403);
   if(!parsed.relationshipId||!parsed.historyFrom||!parsed.audited)throw new AppError('RESOURCE_NOT_FOUND',404);
   return {...parsed,relationshipId:parsed.relationshipId,historyFrom:parsed.historyFrom};
  }).catch((error:unknown)=>{
   if(z.object({code:z.literal('57014')}).safeParse(error).success)throw new AppError('ANALYTICS_TIMEOUT',503);
   throw error;
  });
 }
}
