import {v7} from 'uuid';
import type pg from 'pg';
import {z} from 'zod';
import type {Identity} from '../../security/authentication.js';
import {authorize} from '../../security/policies.js';
import {AppError} from '../../shared/errors.js';
import type {CryptoService,Binding,Envelope} from '../../infrastructure/crypto/service.js';
import type {EntitlementService} from '../entitlements/service.js';
import type {Definition} from './definition.js';
import {definitionSchema} from './definition.js';
import {ToolRepository,type AssignmentRow,type SessionRow} from './repository.js';
import {applicable,validateAnswers,validateAssignment,validateDrafts,type Values,type EngineContext} from './engine.js';
import {assignmentCreate,assignmentPatch,sessionCreate,sessionPatch,sessionComplete,feedbackInput,assignmentView,sessionView,type AssignmentCreate,type AssignmentPatch,type SessionCreate,type SessionPatch} from './contracts.js';
const json=z.record(z.string(),z.unknown());
function canonical(value:unknown):string{if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value!==null&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b,'en')).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';return JSON.stringify(value);}
const denied=()=>{throw new AppError('RESOURCE_NOT_FOUND',404);};
export class ToolService {
 constructor(private readonly repository:ToolRepository,private readonly crypto:CryptoService,private readonly entitlements:EntitlementService){}
 private binding(resource:Binding['resource'],patientId:string,id:string):Binding{return {resource,patientId,id};}
 private async decrypt(value:Envelope,resource:Binding['resource'],patient:string,id:string){return JSON.parse(await this.crypto.decrypt(value,this.binding(resource,patient,id))) as unknown;}
 private encrypt(value:unknown,resource:Binding['resource'],patient:string,id:string){return this.crypto.encrypt(canonical(value),this.binding(resource,patient,id));}
 private async event(c:pg.PoolClient,action:string,id:string){await c.query('SELECT care_api.tool_event($1,$2)',[action,id]);}
 private async eligibility(c:pg.PoolClient,identity:Identity,therapeutic:boolean){
  const r=(await c.query<{allowed:boolean}>(identity.role==='PSYCHOLOGIST'?'SELECT app.tool_professional_access($1) AS allowed':'SELECT app.tool_patient_feature($1,$2) AS allowed',identity.role==='PSYCHOLOGIST'?[identity.userId]:[identity.userId,therapeutic?'THERAPEUTIC_LIBRARY':'SELF_GUIDED_TOOLS'])).rows[0];
  if(!r?.allowed)throw new AppError('FEATURE_NOT_AVAILABLE',403);
 }
 async catalog(identity:Identity,therapeutic:boolean,id?:string){
  authorize(therapeutic?'tools.catalog.therapeutic':'tools.catalog.self',identity);if(identity.role==='PSYCHOLOGIST')await this.entitlements.ensure(identity);
  return this.repository.transaction(identity,async c=>{
   await this.eligibility(c,identity,therapeutic);
   const rows=(await c.query<{id:string;version_id:string;definition:unknown}>(`SELECT DISTINCT ON(t.id) t.id,v.id AS version_id,v.definition FROM app.tools t JOIN app.tool_versions v ON v.tool_id=t.id
    WHERE t.category=$1 AND t.status='PUBLISHED' AND v.status='PUBLISHED' AND ($2::uuid IS NULL OR t.id=$2 OR v.id=$2) ORDER BY t.id,v.published_at DESC,v.id DESC`,[therapeutic?'THERAPEUTIC':'SELF_GUIDED',id??null])).rows;
   if(id&&!rows.length)denied();return rows.map(r=>({id:r.id,toolVersionId:r.version_id,definition:definitionSchema.parse(r.definition)}));
  });
 }
 private async assignmentDto(c:pg.PoolClient,row:AssignmentRow){
  const def=(await this.repository.version(c,row.tool_version_id)).definition;
  // Um vínculo antigo com execução concluída deve aparecer como encerrado,
  // mesmo que tenha sido criado quando allow_reuse=true.
  const alreadyCompleted=row.status==='ACTIVE'&&Boolean((await c.query(
   "SELECT 1 FROM app.tool_sessions WHERE assignment_id=$1 AND status='COMPLETED' LIMIT 1",[row.id]
  )).rowCount);
  return assignmentView.parse({toolName:def.name,toolCode:def.code,toolVersion:def.version,id:row.id,patientId:row.patient_id,psychologistId:row.psychologist_id,relationshipId:row.relationship_id,toolVersionId:row.tool_version_id,
   customInstruction:row.custom_instruction_encrypted?await this.crypto.decrypt(row.custom_instruction_encrypted,this.binding('tool-assignment',row.patient_id,row.id)):null,
   configuration:await this.decrypt(row.config_encrypted,'tool-assignment',row.patient_id,row.id+':config'),availableFrom:row.available_from.toISOString(),availableUntil:row.available_until?.toISOString()??null,allowReuse:false,
   status:alreadyCompleted?'COMPLETED':row.status==='ACTIVE'&&row.available_until&&row.available_until.getTime()<=Date.now()?'EXPIRED':row.status,createdAt:row.created_at.toISOString(),updatedAt:row.updated_at.toISOString()});
 }
 async assign(identity:Identity,patientId:string,raw:AssignmentCreate,key:string){
  authorize('tools.assign',identity);const input=assignmentCreate.parse(raw);await this.entitlements.ensure(identity);
  return this.repository.transaction(identity,async c=>{
   await this.eligibility(c,identity,true);await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[identity.userId+key]);
   const old=(await c.query<AssignmentRow>('SELECT * FROM app.patient_tool_assignments WHERE psychologist_id=$1 AND idempotency_key=$2',[identity.userId,key])).rows[0];
   if(old){if(canonical(await this.decrypt(old.request_encrypted,'tool-assignment',old.patient_id,old.id+':request'))!==canonical({patientId,input}))throw new AppError('IDEMPOTENCY_CONFLICT',409);return this.assignmentDto(c,old);}
   const version=await this.repository.version(c,input.toolVersionId),def=version.definition;
   if(def.category!=='THERAPEUTIC'||version.status!=='PUBLISHED')throw new AppError('TOOL_NOT_ASSIGNABLE',400);
   const rel=(await c.query<{id:string}>('SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2 AND status=\'ACTIVE\' AND app.can_access_patient($2)',[identity.userId,patientId])).rows[0];if(!rel)denied();
   const config=validateAssignment(def,input.configuration,await this.repository.emotions(c));
   if(def.rules.requiresContentReview&&config.contentReviewConfirmed!==true)throw new AppError('PROFESSIONAL_CONTENT_REVIEW_REQUIRED',400);
   if(def.rules.requiresGuidance&&config.priorGuidanceConfirmed!==true)throw new AppError('PROFESSIONAL_GUIDANCE_REQUIRED',400);
   if(def.rules.firstAssignmentInstruction&&!input.customInstruction?.trim()&&!(await c.query('SELECT 1 FROM app.patient_tool_assignments a JOIN app.tool_versions v ON v.id=a.tool_version_id WHERE a.patient_id=$1 AND a.psychologist_id=$2 AND v.tool_id=$3',[patientId,identity.userId,version.tool_id])).rowCount)throw new AppError('CUSTOM_INSTRUCTION_REQUIRED',400);
   const id=v7(),instruction=input.customInstruction?await this.crypto.encrypt(input.customInstruction,this.binding('tool-assignment',patientId,id)):null;
   const from=input.availableFrom??new Date().toISOString();if(input.availableUntil&&Date.parse(input.availableUntil)<=Date.parse(from))throw new AppError('VALIDATION_ERROR',400);
   const row=(await c.query<AssignmentRow>(`INSERT INTO app.patient_tool_assignments(id,patient_id,psychologist_id,relationship_id,tool_version_id,custom_instruction_encrypted,config_encrypted,available_from,available_until,allow_reuse,idempotency_key,request_encrypted)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[id,patientId,identity.userId,rel!.id,input.toolVersionId,instruction,await this.encrypt(config,'tool-assignment',patientId,id+':config'),from,input.availableUntil??null,false,key,await this.encrypt({patientId,input},'tool-assignment',patientId,id+':request')])).rows[0]!;
   await this.event(c,'therapeutic_tool_assigned',id);return this.assignmentDto(c,row);
  });
 }
 async assignments(identity:Identity,patientId:string,limit=30,offset=0){
  authorize('tools.read',identity);if(identity.role==='PATIENT'&&patientId!==identity.userId)denied();
  return this.repository.transaction(identity,async c=>{await this.eligibility(c,identity,true);
   if(identity.role==='PSYCHOLOGIST'&&!(await c.query('SELECT 1 WHERE app.can_access_patient($1)',[patientId])).rowCount)denied();
   // Apply version RLS before pagination: an inaccessible historical version must not fail the whole list.
   const rows=(await c.query<AssignmentRow>('SELECT a.* FROM app.patient_tool_assignments a JOIN app.tool_versions v ON v.id=a.tool_version_id WHERE a.patient_id=$1 ORDER BY a.created_at DESC,a.id DESC LIMIT $2 OFFSET $3',[patientId,limit,offset])).rows;
   return Promise.all(rows.map(r=>this.assignmentDto(c,r)));
  });
 }
 async updateAssignment(identity:Identity,id:string,raw:AssignmentPatch){
  authorize('tools.assign',identity);const input=assignmentPatch.parse(raw);
  return this.repository.transaction(identity,async c=>{await c.query('SELECT care_api.lock_tool_assignment($1)',[id]);const old=await this.repository.assignment(c,id);if(old.psychologist_id!==identity.userId)denied();
   const def=(await this.repository.version(c,old.tool_version_id)).definition;
   if(def.rules.firstAssignmentInstruction&&input.customInstruction!==undefined&&!input.customInstruction?.trim())throw new AppError('CUSTOM_INSTRUCTION_REQUIRED',400);
   const config=input.configuration?validateAssignment(def,input.configuration,await this.repository.emotions(c)):null;
   if(config&&def.rules.requiresContentReview&&config.contentReviewConfirmed!==true)throw new AppError('PROFESSIONAL_CONTENT_REVIEW_REQUIRED',400);
   if(config&&def.rules.requiresGuidance&&config.priorGuidanceConfirmed!==true)throw new AppError('PROFESSIONAL_GUIDANCE_REQUIRED',400);
   const from=input.availableFrom??old.available_from.toISOString(),until=input.availableUntil===undefined?old.available_until?.toISOString()??null:input.availableUntil;
   if(until&&Date.parse(until)<=Date.parse(from))throw new AppError('VALIDATION_ERROR',400);
   const instruction=input.customInstruction===undefined?old.custom_instruction_encrypted:input.customInstruction===null?null:await this.crypto.encrypt(input.customInstruction,this.binding('tool-assignment',old.patient_id,id));
   const row=(await c.query<AssignmentRow>('UPDATE app.patient_tool_assignments SET custom_instruction_encrypted=$2,config_encrypted=$3,available_from=$4,available_until=$5,allow_reuse=$6,status=$7,updated_at=now() WHERE id=$1 RETURNING *',[id,instruction,config?await this.encrypt(config,'tool-assignment',old.patient_id,id+':config'):old.config_encrypted,from,until,false,input.status??old.status])).rows[0]!;
   if(input.status==='CANCELLED')await this.event(c,'assignment_cancelled',id);return this.assignmentDto(c,row);
  });
 }
 private async snapshot(row:SessionRow){return z.strictObject({configuration:json,customInstruction:z.string().nullable()}).parse(await this.decrypt(row.config_snapshot_encrypted,'tool-session',row.patient_id,row.id+':config'));}
 private async context(c:pg.PoolClient,row:SessionRow){
  const snapshot=await this.snapshot(row),answers:Values={};const stored=await this.repository.answers(c,row.id);
  for(const a of stored){const value=await this.decrypt(a.value_encrypted,'tool-answer',row.patient_id,a.id);if(value!==null)answers[a.key]=value;}
  const artifact:Values={};
  if(row.artifact_version_id){const source=(await c.query<{session_id:string}>('SELECT session_id FROM app.tool_artifact_versions WHERE id=$1',[row.artifact_version_id])).rows[0];if(source){const old=await this.repository.session(c,source.session_id);for(const a of await this.repository.answers(c,old.id)){const value=await this.decrypt(a.value_encrypted,'tool-answer',row.patient_id,a.id);if(value!==null)artifact[a.key]=value;}}}
  const sourceAvailable=Boolean(row.source_emotional_record_id&&(await c.query('SELECT 1 FROM app.emotional_records WHERE id=$1 AND patient_id=$2 AND deleted_at IS NULL',[row.source_emotional_record_id,row.patient_id])).rowCount);
  const drafts=row.draft_encrypted?json.parse(await this.decrypt(row.draft_encrypted,'tool-session',row.patient_id,row.id+':draft')):{};
  const context:EngineContext={answers,config:snapshot.configuration,session:{sourceEmotionalRecordId:row.source_emotional_record_id,phase:row.phase,sourceAvailable},artifact,emotionIds:await this.repository.emotions(c)};
  return {context,snapshot,stored,drafts};
 }
 private async sessionDto(c:pg.PoolClient,row:SessionRow){
  const version=await this.repository.version(c,row.tool_version_id),data=await this.context(c,row);
  let sourceContext:unknown=null;
  if(row.source_emotional_record_id){const record=(await c.query<{id:string;patient_id:string;emotion_id:string;intensity:number;context_encrypted:Envelope|null}>('SELECT id,patient_id,emotion_id,intensity,context_encrypted FROM app.emotional_records WHERE id=$1 AND patient_id=$2 AND deleted_at IS NULL',[row.source_emotional_record_id,row.patient_id])).rows[0];
   sourceContext=record?{status:'AVAILABLE',emotionId:record.emotion_id,intensity:record.intensity,intensityScale:{min:1,max:5},context:record.context_encrypted?await this.crypto.decrypt(record.context_encrypted,this.binding('emotional-record',record.patient_id,record.id)):null}:{status:'UNAVAILABLE'};
  }
  return sessionView.parse({id:row.id,patientId:row.patient_id,assignmentId:row.assignment_id,toolVersionId:row.tool_version_id,sourceEmotionalRecordId:row.source_emotional_record_id,artifactVersionId:row.artifact_version_id,status:row.status,phase:row.phase,revision:row.revision,startedAt:row.started_at.toISOString(),lastSavedAt:row.last_saved_at.toISOString(),completedAt:row.completed_at?.toISOString()??null,configuration:data.snapshot.configuration,customInstruction:data.snapshot.customInstruction,definition:version.definition,draftAnswers:data.drafts,answers:data.stored.filter(a=>data.context.answers[a.key]!==undefined).map(a=>({stepId:a.step_id,key:a.key,value:data.context.answers[a.key]})),applicableStepKeys:version.definition.steps.filter(s=>applicable(s,data.context)).map(s=>s.key),artifactContent:row.artifact_version_id?data.context.artifact:version.definition.rules.artifact&&row.status==='COMPLETED'&&row.phase==='CREATE'?Object.fromEntries(Object.entries(data.context.answers).filter(([key])=>['C01','C02','C03','C04','C05'].includes(key))):null,sourceContext});
 }
 async start(identity:Identity,raw:SessionCreate,key:string){
  authorize('tools.execute',identity);const input=sessionCreate.parse(raw);
  return this.repository.transaction(identity,async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[identity.userId+key]);
   const old=(await c.query<SessionRow>('SELECT * FROM app.tool_sessions WHERE patient_id=$1 AND idempotency_key=$2',[identity.userId,key])).rows[0];
   if(old){if(canonical(await this.decrypt(old.request_encrypted,'tool-session',old.patient_id,old.id+':request'))!==canonical(input))throw new AppError('IDEMPOTENCY_CONFLICT',409);return this.sessionDto(c,old);}
   const version=await this.repository.version(c,input.toolVersionId),def=version.definition;
   await this.eligibility(c,identity,def.category==='THERAPEUTIC');
   let configuration:Values={},customInstruction:string|null=null;
   if(def.category==='THERAPEUTIC'){
    if(!input.assignmentId)throw new AppError('TOOL_ASSIGNMENT_REQUIRED',400);
    await c.query('SELECT care_api.lock_tool_assignment($1)',[input.assignmentId]);
    const assignment=await this.repository.assignment(c,input.assignmentId);
    if(assignment.patient_id!==identity.userId||assignment.tool_version_id!==input.toolVersionId)denied();
    if((await c.query("SELECT 1 FROM app.tool_sessions WHERE assignment_id=$1 AND status='COMPLETED' LIMIT 1",[assignment.id])).rowCount)
     throw new AppError('TOOL_ASSIGNMENT_ALREADY_COMPLETED',409);
    const dto=await this.assignmentDto(c,assignment);configuration=dto.configuration;customInstruction=dto.customInstruction;
   }else if(input.assignmentId||input.sourceEmotionalRecordId||input.artifactVersionId||input.replaceArtifactId)throw new AppError('INVALID_TOOL_REFERENCE',400);
   if(input.replaceArtifactId){
    if(def.code!=='TE-003'||!(await c.query("SELECT 1 FROM app.tool_artifacts WHERE id=$1 AND patient_id=$2 AND tool_id=$3 AND status='ACTIVE'",[input.replaceArtifactId,identity.userId,version.tool_id])).rowCount)denied();
   }
   if(input.sourceEmotionalRecordId){if(def.code!=='TCC-001')throw new AppError('INVALID_TOOL_REFERENCE',400);if(!(await c.query('SELECT 1 FROM app.emotional_records WHERE id=$1 AND patient_id=$2 AND deleted_at IS NULL',[input.sourceEmotionalRecordId,identity.userId])).rowCount)denied();}
   const id=v7(),phase=input.artifactVersionId?'USE':def.rules.phases[0]!;
   const row=(await c.query<SessionRow>(`INSERT INTO app.tool_sessions(id,patient_id,assignment_id,tool_version_id,source_emotional_record_id,artifact_version_id,config_snapshot_encrypted,phase,idempotency_key,request_encrypted)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,[id,identity.userId,input.assignmentId??null,input.toolVersionId,input.sourceEmotionalRecordId??null,input.artifactVersionId??null,await this.encrypt({configuration,customInstruction},'tool-session',identity.userId,id+':config'),phase,key,await this.encrypt(input,'tool-session',identity.userId,id+':request')])).rows[0]!;
   const reused=input.assignmentId&&(await c.query('SELECT 1 FROM app.tool_sessions WHERE assignment_id=$1 AND id<>$2 LIMIT 1',[input.assignmentId,id])).rowCount;
   await this.event(c,def.category==='SELF_GUIDED'?'self_guided_tool_started':reused?'therapeutic_tool_reused':'therapeutic_tool_started',id);return this.sessionDto(c,row);
  });
 }
 async get(identity:Identity,id:string){authorize('tools.read',identity);return this.repository.transaction(identity,async c=>{const row=await this.repository.session(c,id);const result=await this.sessionDto(c,row);if(identity.role==='PATIENT'&&row.status==='IN_PROGRESS'&&result.definition.category==='THERAPEUTIC')await this.event(c,'therapeutic_tool_resumed',id);return result;});}
 async list(identity:Identity,patientId:string,limit=30,offset=0){authorize('tools.read',identity);if(identity.role==='PATIENT'&&identity.userId!==patientId)denied();return this.repository.transaction(identity,async c=>{if(identity.role==='PSYCHOLOGIST'&&!(await c.query('SELECT 1 WHERE app.can_access_patient($1) AND app.tool_professional_access($2)',[patientId,identity.userId])).rowCount)denied();return (await c.query<{id:string;tool_version_id:string;assignment_id:string|null;status:SessionRow['status'];started_at:Date;completed_at:Date|null;has_saved_content:boolean;tool_name:string;tool_code:string;tool_version:string}>(`SELECT s.id,s.tool_version_id,s.assignment_id,s.status,s.started_at,s.completed_at,
    (s.artifact_version_id IS NOT NULL OR EXISTS (SELECT 1 FROM app.tool_answers answer WHERE answer.session_id=s.id)) AS has_saved_content,
    v.definition->>'name' AS tool_name,v.definition->>'code' AS tool_code,v.version AS tool_version
    FROM app.tool_sessions s JOIN app.tool_versions v ON v.id=s.tool_version_id
    WHERE s.patient_id=$1 ORDER BY s.started_at DESC,s.id DESC LIMIT $2 OFFSET $3`,[patientId,limit,offset])).rows.map(r=>({id:r.id,toolVersionId:r.tool_version_id,toolName:r.tool_name,toolCode:r.tool_code,toolVersion:r.tool_version,status:r.status,startedAt:r.started_at.toISOString(),assignmentId:r.assignment_id,completedAt:r.completed_at?.toISOString()??null,hasSavedContent:r.has_saved_content}));});}
 async save(identity:Identity,id:string,raw:SessionPatch|{revision:number},key:string,complete=false){
  authorize('tools.execute',identity);const input=complete?sessionComplete.parse(raw):sessionPatch.parse(raw);
  return this.repository.transaction(identity,async c=>{
   const row=await this.repository.session(c,id,true);if(row.patient_id!==identity.userId)denied();
   const previous=(await c.query<{request_encrypted:Envelope}>('SELECT request_encrypted FROM app.tool_session_mutations WHERE session_id=$1 AND idempotency_key=$2',[id,key])).rows[0];
   const request={complete,input};if(previous){if(canonical(await this.decrypt(previous.request_encrypted,'tool-mutation',row.patient_id,id+':'+key))!==canonical(request))throw new AppError('IDEMPOTENCY_CONFLICT',409);return this.sessionDto(c,row);}
   if(row.status!=='IN_PROGRESS')throw new AppError('TOOL_SESSION_CLOSED',409);if(row.revision!==input.revision)throw new AppError('TOOL_REVISION_CONFLICT',409);
   const closePatch=complete?null:input as SessionPatch;
   if(closePatch?.status==='ABANDONED'){
    // Close without resaving or revalidating old answers/drafts. The DB guard
    // restricts this privileged legacy transition to the patient who owns it.
    if(closePatch.answers.length!==0||closePatch.draftAnswers!==undefined||closePatch.phase!==undefined)
     throw new AppError('VALIDATION_ERROR',400);
    const closed=(await c.query<SessionRow>("UPDATE app.tool_sessions SET status='ABANDONED',revision=revision+1,updated_at=now() WHERE id=$1 RETURNING *",[id])).rows[0];
    if(!closed)throw new AppError('RESOURCE_NOT_FOUND',404);
    await c.query('INSERT INTO app.tool_session_mutations(session_id,idempotency_key,request_encrypted,result_revision) VALUES($1,$2,$3,$4)',[id,key,await this.encrypt(request,'tool-mutation',row.patient_id,id+':'+key),closed.revision]);
    return this.sessionDto(c,closed);
   }
   await c.query('SELECT care_api.lock_tool_session($1)',[id]);
   if(!(await c.query('SELECT 1 WHERE app.tool_session_write($1)',[id])).rowCount)denied();
   const def=(await this.repository.version(c,row.tool_version_id)).definition,data=await this.context(c,row);
   const patch=complete?null:input as SessionPatch;
   if(patch?.phase){if(!def.rules.phases.includes(patch.phase)||(['CREATE','USE'].includes(patch.phase)&&patch.phase!==row.phase))throw new AppError('INVALID_TOOL_PHASE',400);data.context.session.phase=patch.phase;}
   const entries=patch?.answers??[];
   if(def.version!=='1.0'&&row.phase==='REVIEW'&&patch?.phase!=='PLAN')for(const a of entries){const step=def.steps.find(s=>s.id===a.stepId);if(step?.config.phase==='PLAN'&&canonical(data.context.answers[step.key]??null)!==canonical(a.value))throw new AppError('TOOL_PLAN_READ_ONLY',400);}
   if(new Set(entries.map(a=>a.stepId)).size!==entries.length)throw new AppError('INVALID_TOOL_ANSWER',400);
   for(const a of entries){const step=def.steps.find(s=>s.id===a.stepId);if(!step||step.config.answer===null)throw new AppError('INVALID_TOOL_STEP',400);if(a.value===null)delete data.context.answers[step.key];else data.context.answers[step.key]=a.value;}
   const drafts=patch?.draftAnswers??data.drafts;
   validateDrafts(def,drafts,data.context);
   if(complete&&Object.keys(drafts).length)throw new AppError('TOOL_DRAFT_INCOMPLETE',400);
   validateAnswers(def,data.context,complete);
   if(def.version!=='1.0'&&patch?.phase==='REVIEW'&&row.phase==='PLAN'){const plan={...def,steps:def.steps.filter(s=>s.config.phase==='PLAN')};validateAnswers(plan,{...data.context,answers:Object.fromEntries(Object.entries(data.context.answers).filter(([k])=>plan.steps.some(s=>s.key===k)))},true);if(Object.keys(drafts).some(k=>plan.steps.some(s=>s.key===k)))throw new AppError('TOOL_DRAFT_INCOMPLETE',400);}
   if(complete&&def.code==='TCC-002'&&row.phase!=='REVIEW')throw new AppError('TOOL_REVIEW_REQUIRED',400);
   for(const a of entries){const answerId=data.stored.find(old=>old.step_id===a.stepId)?.id??v7();await c.query('INSERT INTO app.tool_answers(id,session_id,tool_version_id,step_id,value_encrypted) VALUES($1,$2,$3,$4,$5) ON CONFLICT(session_id,step_id) DO UPDATE SET value_encrypted=EXCLUDED.value_encrypted,updated_at=now()',[answerId,id,row.tool_version_id,a.stepId,await this.encrypt(a.value,'tool-answer',row.patient_id,answerId)]);}
   const updated=(await c.query<SessionRow>('UPDATE app.tool_sessions SET status=$2,phase=$3,revision=revision+1,last_saved_at=now(),updated_at=now(),draft_encrypted=$4,completed_at=CASE WHEN $2=\'COMPLETED\' THEN now() ELSE NULL END WHERE id=$1 RETURNING *',[id,complete?'COMPLETED':patch?.status??row.status,patch?.phase??row.phase,await this.encrypt(drafts,'tool-session',row.patient_id,id+':draft')])).rows[0];if(!updated)denied();
   await c.query('INSERT INTO app.tool_session_mutations(session_id,idempotency_key,request_encrypted,result_revision) VALUES($1,$2,$3,$4)',[id,key,await this.encrypt(request,'tool-mutation',row.patient_id,id+':'+key),row.revision+1]);
   if(complete){await this.event(c,def.category==='SELF_GUIDED'?'self_guided_tool_completed':'therapeutic_tool_completed',id);if(def.rules.artifact&&row.phase==='CREATE')await this.activateArtifact(c,updated!,def);}
   return this.sessionDto(c,updated!);
  });
 }
 private async activateArtifact(c:pg.PoolClient,row:SessionRow,def:Definition){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[row.patient_id+':artifacts']);
  const request=sessionCreate.parse(await this.decrypt(row.request_encrypted,'tool-session',row.patient_id,row.id+':request'));
  if(!request.replaceArtifactId&&Number((await c.query('SELECT count(*) FROM app.tool_artifacts WHERE patient_id=$1 AND status=\'ACTIVE\'',[row.patient_id])).rows[0].count)>=8)throw new AppError('TOOL_ARTIFACT_LIMIT',409);
  const values=await this.context(c,row);if(values.context.answers['C06']!==true)throw new AppError('TOOL_CONFIRMATION_REQUIRED',400);
  const tool=(await c.query<{tool_id:string}>('SELECT tool_id FROM app.tool_versions WHERE id=$1',[row.tool_version_id])).rows[0]!;const artifact=request.replaceArtifactId??v7();
  if(!request.replaceArtifactId)await c.query('INSERT INTO app.tool_artifacts(id,patient_id,tool_id) VALUES($1,$2,$3)',[artifact,row.patient_id,tool.tool_id]);
  const next=Number((await c.query('SELECT coalesce(max(version),0)+1 AS n FROM app.tool_artifact_versions WHERE artifact_id=$1',[artifact])).rows[0].n);
  await c.query('INSERT INTO app.tool_artifact_versions(id,artifact_id,patient_id,session_id,version) VALUES($1,$2,$3,$4,$5)',[v7(),artifact,row.patient_id,row.id,next]);
  void def;
 }
 async artifacts(identity:Identity,patientId:string,limit=30,offset=0){
  authorize('tools.read',identity);if(identity.role==='PATIENT'&&patientId!==identity.userId)denied();
  return this.repository.transaction(identity,async c=>{
   if(identity.role==='PSYCHOLOGIST'&&!(await c.query('SELECT 1 WHERE app.can_access_patient($1) AND app.tool_professional_access($2)',[patientId,identity.userId])).rowCount)denied();
   const rows=(await c.query<{id:string;status:'ACTIVE'|'ARCHIVED';version_id:string;version:number;session_id:string}>(`SELECT ar.id,ar.status,av.id AS version_id,av.version,av.session_id FROM app.tool_artifacts ar
    JOIN LATERAL(SELECT * FROM app.tool_artifact_versions WHERE artifact_id=ar.id ORDER BY version DESC LIMIT 1) av ON true
    WHERE ar.patient_id=$1 ORDER BY ar.created_at DESC,ar.id DESC LIMIT $2 OFFSET $3`,[patientId,limit,offset])).rows;
   return Promise.all(rows.map(async r=>({id:r.id,status:r.status,versionId:r.version_id,version:r.version,session:await this.sessionDto(c,await this.repository.session(c,r.session_id))})));
  });
 }
 async archiveArtifact(identity:Identity,id:string){
  authorize('tools.execute',identity);
  return this.repository.transaction(identity,async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[identity.userId+':artifacts']);
   const row=(await c.query<{id:string}>("UPDATE app.tool_artifacts SET status='ARCHIVED',updated_at=now() WHERE id=$1 AND patient_id=$2 RETURNING id",[id,identity.userId])).rows[0];
   if(!row)denied();return {id,status:'ARCHIVED' as const};
  });
 }
 async feedback(identity:Identity,id:string,raw:z.infer<typeof feedbackInput>){
  authorize('tools.feedback',identity);const input=feedbackInput.parse(raw);
  if(!(identity.role==='PATIENT'?['EASY','NEUTRAL','DIFFICULT']:['USEFUL','PARTIALLY_USEFUL','NOT_USEFUL']).includes(input.rating))throw new AppError('INVALID_TOOL_FEEDBACK',400);
  return this.repository.transaction(identity,async c=>{const session=await this.repository.session(c,id);if(session.status!=='COMPLETED')throw new AppError('TOOL_SESSION_NOT_COMPLETED',409);
   if(input.comment&&(await this.repository.version(c,session.tool_version_id)).definition.category==='SELF_GUIDED')throw new AppError('SELF_GUIDED_TEXT_NOT_ALLOWED',400);
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id+':feedback:'+identity.userId]);
   const old=(await c.query<{id:string}>('SELECT id FROM app.tool_feedback WHERE session_id=$1 AND actor_user_id=$2',[id,identity.userId])).rows[0];const feedbackId=old?.id??v7();
   const encrypted=input.comment?await this.crypto.encrypt(input.comment,this.binding('tool-feedback',session.patient_id,feedbackId)):null;
   await c.query('INSERT INTO app.tool_feedback(id,session_id,actor_user_id,role,rating,comment_encrypted) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(session_id,actor_user_id) DO UPDATE SET rating=EXCLUDED.rating,comment_encrypted=EXCLUDED.comment_encrypted,updated_at=now()',[feedbackId,id,identity.userId,identity.role,input.rating,encrypted]);return {id:feedbackId,rating:input.rating};
  });
 }
}



