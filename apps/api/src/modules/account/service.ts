import { GoalService } from '../goals/service.js';
import sharp from 'sharp';
import {v7} from 'uuid';
import type pg from 'pg';
import {z} from 'zod';
import type {Identity} from '../../security/authentication.js';
import {authorize} from '../../security/policies.js';
import {AppError} from '../../shared/errors.js';
import {withIdentity} from '../../infrastructure/database/transaction.js';
import type {CryptoService,Binding} from '../../infrastructure/crypto/service.js';
import type {EmailDelivery,EmailMessage} from '../../infrastructure/email/service.js';
import type {AuthService} from '../auth/service.js';
import {hashRefreshToken,newRefreshToken} from '../auth/tokens.js';
import {emailSchema} from '../auth/contracts.js';
import {DEFAULT_ACTIVITY_TIME_ZONE} from '../care/home-focus-rules.js';
const message=z.strictObject({to:emailSchema,kind:z.enum(['confirm-email-change','email-change-requested','email-changed','account-closed','account-recovery','account-restored','account-restored-password-reset']),token:z.string().max(43)});
const binding=(id:string,userId:string)=>({resource:'account-email' as const,patientId:userId,id});
type PatientDetails = {
 firstName:string|null;
 lastName:string|null;
 pronouns:'SHE_HER'|'HE_HIM'|'THEY_THEM'|'OTHER'|'PREFER_NOT_TO_SAY'|null;
 pronounsCustom:string|null;
};
type Row=Record<string,unknown>;
export class AccountService {
 constructor(private readonly pool:pg.Pool,private readonly auth:AuthService,private readonly crypto:CryptoService,private readonly email:EmailDelivery,private readonly fallbackTimeZone:string=DEFAULT_ACTIVITY_TIME_ZONE){}
 private async notice(id:string,actor:Identity,to:string,kind:EmailMessage['kind'],token=''){return this.crypto.encrypt(JSON.stringify({to,kind,token}),binding(id,actor.userId));}

 /** Dados pessoais privativos do paciente. */
 async patientDetails(actor:Identity):Promise<PatientDetails>{
  if(actor.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
  return withIdentity(this.pool,actor,async client=>{
   const row=(await client.query<{details:PatientDetails|null}>(
    'SELECT care_api.read_own_patient_details() AS details')).rows[0];
   if(!row?.details)throw new AppError('RESOURCE_NOT_FOUND',404);
   return row.details;
  });
 }
 async updatePatientDetails(actor:Identity,input:PatientDetails):Promise<PatientDetails>{
  if(actor.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
  return withIdentity(this.pool,actor,async client=>{
   const row=(await client.query<{details:PatientDetails|null}>(
    'SELECT care_api.update_own_patient_details($1,$2,$3,$4) AS details',
    [input.firstName,input.lastName,input.pronouns,input.pronounsCustom]
   )).rows[0];
   if(!row?.details)throw new AppError('RESOURCE_NOT_FOUND',404);
   return row.details;
  });
 }

  /** Images are private, stripped of metadata, and do not depend on a subscription. */
  async putPatientPhoto(actor:Identity,input:Buffer):Promise<{available:true;version:number}>{
    if(actor.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
    if(input.length<32||input.length>5242880)throw new AppError('INVALID_IMAGE',400);
    let bytes:Buffer;
    try {
      const image=sharp(input,{limitInputPixels:16000000,animated:false,failOn:'error'});
      const metadata=await image.metadata();
      if(!['jpeg','png','webp'].includes(metadata.format??'')||
        !metadata.width||!metadata.height||metadata.width>4096||metadata.height>4096||
        (metadata.pages??1)!==1)throw Error('Invalid image dimensions');
      // .webp() without .withMetadata() strips EXIF/GPS/ICC metadata.
      bytes=await image.rotate().resize(256,256,{fit:'cover',position:'centre'})
        .webp({quality:78,effort:4}).toBuffer();
      if(bytes.length>131072||bytes.subarray(0,4).toString('ascii')!=='RIFF'||
         bytes.subarray(8,12).toString('ascii')!=='WEBP')throw Error('Invalid image output');
    }catch {throw new AppError('INVALID_IMAGE',400);}
    return withIdentity(this.pool,actor,async client=>{
      const version=(await client.query<{version:string}>(
       'SELECT care_api.set_own_patient_photo($1) AS version',[bytes])).rows[0]?.version;
      if(!version)throw new AppError('RESOURCE_NOT_FOUND',404);
      return {available:true as const,version:Number(version)};
    });
  }
  async clearPatientPhoto(actor:Identity):Promise<{available:false;version:0}>{
    if(actor.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
    await withIdentity(this.pool,actor,async client=>{
      await client.query('SELECT care_api.clear_own_patient_photo()');
    });
    return {available:false,version:0};
  }
  async patientPhotoStatus(actor:Identity):Promise<{available:boolean;version:number}>{
    if(actor.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
    return withIdentity(this.pool,actor,async client=>{
      const row=(await client.query<{available:boolean;version:string}>(
        'SELECT available,version FROM care_api.own_patient_photo_status()')).rows[0];
      if(!row)throw new AppError('ACCESS_DENIED',403);
      return {available:row.available,version:Number(row.version)};
    });
  }
  async readPatientPhoto(actor:Identity,patientId:string):Promise<Buffer>{
    if(actor.role!=='PATIENT'&&actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
    return withIdentity(this.pool,actor,async client=>{
      const row=(await client.query<{image_bytes:Buffer}>(
        'SELECT image_bytes FROM care_api.read_patient_photo($1)',[patientId])).rows[0];
      if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);
      return row.image_bytes;
    });
  }
  async linkedPatientPhotoIds(actor:Identity):Promise<string[]>{
    if(actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
    return withIdentity(this.pool,actor,async client=>
      (await client.query<{patient_id:string}>(
        'SELECT patient_id FROM care_api.visible_patient_photo_ids()')).rows.map(row=>row.patient_id));
  }

 /** Private account avatar. Not a Professional Space logo; no plan is required. */
 async putProfessionalPhoto(actor:Identity,input:Buffer):Promise<{available:true;version:number}>{
   if(actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
   if(input.length<32||input.length>5242880)throw new AppError('INVALID_IMAGE',400);
   let bytes:Buffer;
   try {
     const image=sharp(input,{limitInputPixels:16000000,animated:false,failOn:'error'});
     const metadata=await image.metadata();
     if(!['jpeg','png','webp'].includes(metadata.format??'')||
       !metadata.width||!metadata.height||metadata.width>4096||metadata.height>4096||
       (metadata.pages??1)!==1)throw Error('Invalid image dimensions');
     bytes=await image.rotate().resize(256,256,{fit:'cover',position:'centre'})
       .webp({quality:78,effort:4}).toBuffer();
     if(bytes.length>131072||bytes.subarray(0,4).toString('ascii')!=='RIFF'||
        bytes.subarray(8,12).toString('ascii')!=='WEBP')throw Error('Invalid image output');
   }catch{throw new AppError('INVALID_IMAGE',400);}
   return withIdentity(this.pool,actor,async client=>{
     const version=(await client.query<{version:string}>(
       'SELECT care_api.set_own_professional_photo($1) AS version',[bytes])).rows[0]?.version;
     if(!version)throw new AppError('RESOURCE_NOT_FOUND',404);
     return {available:true as const,version:Number(version)};
   });
 }
 async clearProfessionalPhoto(actor:Identity):Promise<{available:false;version:0}>{
   if(actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
   await withIdentity(this.pool,actor,async client=>{
     await client.query('SELECT care_api.clear_own_professional_photo()');
   });
   return {available:false,version:0};
 }
 async professionalPhotoStatus(actor:Identity):Promise<{available:boolean;version:number}>{
   if(actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
   return withIdentity(this.pool,actor,async client=>{
     const row=(await client.query<{available:boolean;version:string}>(
       'SELECT available,version FROM care_api.own_professional_photo_status()')).rows[0];
     if(!row)throw new AppError('ACCESS_DENIED',403);
     return {available:row.available,version:Number(row.version)};
   });
 }
 async readProfessionalPhoto(actor:Identity):Promise<Buffer>{
   if(actor.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
   return withIdentity(this.pool,actor,async client=>{
     const row=(await client.query<{image_bytes:Buffer}>(
       'SELECT image_bytes FROM care_api.read_own_professional_photo()')).rows[0];
     if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);
     return row.image_bytes;
   });
 }

 async requestEmail(actor:Identity,password:string,newEmail:string) {
  authorize('account.manage',actor);const current=await this.auth.reauthenticate(actor,password),token=newRefreshToken(),job=v7(),notice=v7();
  const verification=await this.notice(job,actor,newEmail,'confirm-email-change',token),notification=await this.notice(notice,actor,current.email,'email-change-requested');
  const ok=await withIdentity(this.pool,actor,async c=>(await c.query<{ok:boolean}>('SELECT auth_api.request_email_change($1,$2,$3,$4,$5,$6,$7) AS ok',[current.passwordHash,newEmail,hashRefreshToken(token),job,verification,notice,notification])).rows[0]!.ok);
  if(!ok)throw new AppError('INVALID_CREDENTIALS',401);
 }
 async confirmEmail(actor:Identity,token:string) {
  authorize('account.manage',actor);const current=await this.auth.me(actor),notice=v7(),notification=await this.notice(notice,actor,current.email,'email-changed');
  const ok=await withIdentity(this.pool,actor,async c=>(await c.query<{ok:boolean}>('SELECT auth_api.confirm_email_change($1,$2,$3) AS ok',[hashRefreshToken(token),notice,notification])).rows[0]!.ok);
  if(!ok)throw new AppError('INVALID_EMAIL_CHANGE_TOKEN',400);
 }
 async close(actor:Identity,password:string) {
  authorize('account.manage',actor);const current=await this.auth.reauthenticate(actor,password),notice=v7(),notification=await this.notice(notice,actor,current.email,'account-closed');
  const result=await withIdentity(this.pool,actor,async c=>(await c.query<{result:string}>('SELECT auth_api.close_account($1,$2,$3) AS result',[current.passwordHash,notice,notification])).rows[0]!.result);
  if(result!=='DEACTIVATED')throw new AppError(result,result==='INVALID_CREDENTIALS'?401:409);
  return {status:'DEACTIVATED' as const,dataDisposition:'RETAINED_PENDING_POLICY' as const};
 }
 async deliverOne():Promise<'EMPTY'|'DELIVERED'|'SKIPPED'|'RETRY'> {
  const claim=v7(),job=(await this.pool.query<{id:string;user_id:string;kind:string;payload_encrypted:unknown}>('SELECT * FROM auth_api.claim_account_mail($1)',[claim])).rows[0];if(!job)return 'EMPTY';
  try {
   const mail=message.parse(JSON.parse(await this.crypto.decrypt(job.payload_encrypted,binding(job.id,job.user_id))));if(mail.kind!==job.kind)throw Error('Message binding mismatch');
   const ok=(await this.pool.query<{ok:boolean}>('SELECT auth_api.prepare_account_mail($1,$2,$3) AS ok',[job.id,claim,hashRefreshToken(mail.token)])).rows[0]?.ok;if(!ok)return 'SKIPPED';
   await this.email.send(mail);await this.pool.query('SELECT auth_api.finish_account_mail($1,$2,true)',[job.id,claim]);return 'DELIVERED';
  }catch{await this.pool.query('SELECT auth_api.finish_account_mail($1,$2,false)',[job.id,claim]);return 'RETRY';}
 }
 async exportData(actor:Identity,password:string) {
  authorize('account.export',actor);const current=await this.auth.reauthenticate(actor,password);
  return withIdentity(this.pool,actor,async c=>{
   await c.query("SET LOCAL statement_timeout='15s'");
   if(!(await c.query<{ok:boolean}>('SELECT auth_api.audit_data_export($1) AS ok',[current.passwordHash])).rows[0]?.ok)throw new AppError('INVALID_CREDENTIALS',401);
   let size=0;const budget=(value:unknown)=>{size+=Buffer.byteLength(JSON.stringify(value));if(size>25*1024*1024)throw new AppError('EXPORT_TOO_LARGE',413);};
   const rows=async(sql:string)=>{const result=(await c.query<Row>(sql+' LIMIT 10001',[actor.userId])).rows;if(result.length>10000)throw new AppError('EXPORT_TOO_LARGE',413);budget(result);return result;};
   const decrypt=async(data:Row[],fields:Array<{encrypted:string;plain:string;resource:Binding['resource'];suffix?:string;json?:boolean}>)=>{
    const result=[];for(const row of data){const value={...row};for(const field of fields){const encrypted=row[field.encrypted];delete value[field.encrypted];const text=encrypted==null?null:await this.crypto.decrypt(encrypted,{resource:field.resource,patientId:actor.userId,id:String(row.id)+(field.suffix??'')});value[field.plain]=field.json&&text!==null?JSON.parse(text):text;}budget(value);result.push(value);}return result;
   };
   if(actor.role==='PSYCHOLOGIST')return this.exportProfessional(c,decrypt,budget);
   // Explicit allowlists: never SELECT *, invoke privileged content readers or emit storage keys/receipts.
   const account=(await rows('SELECT id,email,display_name,role,status,email_verified_at,created_at,updated_at,time_zone AS "timeZone",time_zone_source AS "timeZoneSource" FROM app.users WHERE id=$1'))[0];
   const patientPersonalDetails=(await c.query<{details:PatientDetails|null}>('SELECT care_api.read_own_patient_details() AS details')).rows[0]?.details??null;
   const relationships=await rows('SELECT id,psychologist_id,status,started_at,ended_at,history_access_from,created_at,updated_at FROM app.psychologist_patient_relationships WHERE patient_id=$1 ORDER BY created_at,id');
   const consents=await rows('SELECT id,relationship_id,scope,history_access_from,created_at,revoked_at FROM app.consents WHERE patient_id=$1 ORDER BY created_at,id');
   const emotionalRecords=await decrypt(await rows('SELECT id,client_generated_id,emotion_id,emotion_variant_id,intensity,occurred_at,time_zone AS "timeZone",local_date::text AS "localDate",context_encrypted,context_tags,context_analysis_allowed,version,created_at,updated_at,deleted_at FROM app.emotional_records WHERE patient_id=$1 ORDER BY occurred_at,id'),[{encrypted:'context_encrypted',plain:'context',resource:'emotional-record'}]);
   const sessionItems=await decrypt(await rows('SELECT id,client_generated_id,type,text_content_encrypted,audio_duration_seconds,audio_size_bytes,authored_at,version,created_at,updated_at,deleted_at FROM app.session_items WHERE patient_id=$1 ORDER BY authored_at,id'),[{encrypted:'text_content_encrypted',plain:'content',resource:'session-item'}]);
   const assignments=await decrypt(await rows('SELECT id,psychologist_id,relationship_id,tool_version_id,custom_instruction_encrypted,config_encrypted,available_from,available_until,allow_reuse,status,created_at,updated_at FROM app.patient_tool_assignments WHERE patient_id=$1 ORDER BY created_at,id'),[{encrypted:'custom_instruction_encrypted',plain:'customInstruction',resource:'tool-assignment'},{encrypted:'config_encrypted',plain:'configuration',resource:'tool-assignment',suffix:':config',json:true},{encrypted:'draft_encrypted',plain:'draftAnswers',resource:'tool-session',suffix:':draft',json:true}]);
   const toolSessions=await decrypt(await rows('SELECT id,assignment_id,tool_version_id,source_emotional_record_id,artifact_version_id,config_snapshot_encrypted,draft_encrypted,status,phase,revision,started_at,last_saved_at,completed_at,created_at,updated_at FROM app.tool_sessions WHERE patient_id=$1 ORDER BY created_at,id'),[{encrypted:'config_snapshot_encrypted',plain:'configurationSnapshot',resource:'tool-session',suffix:':config',json:true},{encrypted:'draft_encrypted',plain:'draftAnswers',resource:'tool-session',suffix:':draft',json:true}]);
   const answers=await decrypt(await rows('SELECT a.id,a.session_id,a.tool_version_id,a.step_id,a.value_encrypted,a.created_at,a.updated_at FROM app.tool_answers a JOIN app.tool_sessions s ON s.id=a.session_id WHERE s.patient_id=$1 ORDER BY a.created_at,a.id'),[{encrypted:'value_encrypted',plain:'value',resource:'tool-answer',json:true}]);
   const feedback=await decrypt(await rows('SELECT f.id,f.session_id,f.actor_user_id,f.role,f.rating,f.comment_encrypted,f.created_at,f.updated_at FROM app.tool_feedback f JOIN app.tool_sessions s ON s.id=f.session_id WHERE s.patient_id=$1 ORDER BY f.created_at,f.id'),[{encrypted:'comment_encrypted',plain:'comment',resource:'tool-feedback'}]);
   const artifacts=await rows('SELECT id,tool_id,status,created_at,updated_at FROM app.tool_artifacts WHERE patient_id=$1 ORDER BY created_at,id');
   const artifactVersions=await rows('SELECT id,artifact_id,session_id,version,created_at FROM app.tool_artifact_versions WHERE patient_id=$1 ORDER BY created_at,id');
   const toolDefinitions=await rows('SELECT v.id,v.tool_id,v.version,v.definition FROM app.tool_versions v WHERE EXISTS(SELECT 1 FROM app.tool_sessions s WHERE s.patient_id=$1 AND s.tool_version_id=v.id) OR EXISTS(SELECT 1 FROM app.patient_tool_assignments a WHERE a.patient_id=$1 AND a.tool_version_id=v.id) ORDER BY v.id');
   const emotionCatalog=await rows('SELECT e.id,e.code,e.name,e.valence FROM app.emotions e WHERE EXISTS(SELECT 1 FROM app.emotional_records r WHERE r.patient_id=$1 AND r.emotion_id=e.id) ORDER BY e.id');
   const emotionVariants=await rows('SELECT v.id,v.emotion_id,v.code,v.name FROM app.emotion_variants v WHERE EXISTS(SELECT 1 FROM app.emotional_records r WHERE r.patient_id=$1 AND r.emotion_variant_id=v.id) ORDER BY v.id');
   const careGoals=await new GoalService(this.pool,this.crypto,this.fallbackTimeZone).list(actor,null,true);
   const productFeedbackRows=(await c.query<Row>('SELECT * FROM care_api.export_own_product_feedback() LIMIT 10001')).rows;if(productFeedbackRows.length>10000)throw new AppError('EXPORT_TOO_LARGE',413);budget(productFeedbackRows);
   // Mesmo recurso/AAD usado por FeedbackService.submit (resource 'product-feedback', patientId=autor, id=relato).
   const productFeedback=await decrypt(productFeedbackRows,[{encrypted:'message_encrypted',plain:'message',resource:'product-feedback'}]);
   const photo=await this.photoMetadata(c,'/api/v1/me/patient-photo');
   const audio=sessionItems.filter(item=>item.type==='AUDIO').map(item=>({id:item.id,durationSeconds:item.audio_duration_seconds,sizeBytes:item.audio_size_bytes,authoredAt:item.authored_at,createdAt:item.created_at,deletedAt:item.deleted_at,downloadAvailable:item.deleted_at==null}));
   const exported={subjectRole:'PATIENT' as const,careGoals,productFeedback,patientPersonalDetails,schemaVersion:1 as const,generatedAt:new Date().toISOString(),account,relationships,consents,emotionalRecords,sessionItems,assignments,toolSessions,answers,feedback,artifacts,artifactVersions,toolDefinitions,emotionCatalog,emotionVariants,media:{included:'METADATA_ONLY',downloadEndpoint:'/api/v1/session-items/:id/audio-url',downloadMethod:'POST',requiresActiveAuthentication:true,notes:'Os bytes de foto e audio nao fazem parte deste arquivo; baixe-os pelos endpoints autenticados, com sessao ativa. Audios de itens excluidos nao podem mais ser baixados.',audio,photo},retention:{includesRetainedSoftDeletedRecords:true,physicalErasurePolicy:'UNDEFINED'}};
   budget(exported);return JSON.parse(JSON.stringify(exported)) as typeof exported;
  },{repeatableRead:true});
 }

 /** Metadados (nunca bytes) da foto do próprio titular, lidos por função que filtra por app.current_user_id(). */
 private async photoMetadata(c:pg.PoolClient,endpoint:string){
  const row=(await c.query<{version:string;size_bytes:number;updated_at:Date}>('SELECT version,size_bytes,updated_at FROM care_api.export_own_photo_metadata()')).rows[0];
  if(!row)return {available:false as const};
  return {available:true as const,version:Number(row.version),contentType:'image/webp',sizeBytes:row.size_bytes,updatedAt:row.updated_at,downloadEndpoint:endpoint,downloadMethod:'GET' as const};
 }
 /**
  * Exportação da psicóloga: SOMENTE dados da própria titular. Cada leitura filtra por app.current_user_id() no banco
  * (RLS ou função SECURITY DEFINER sem parâmetro de usuário). Nenhuma tabela de pacientes é lida; vínculos e convites
  * saem como contagens e datas/estado sem identificador do paciente nem id do vínculo.
  */
 private async exportProfessional(c:pg.PoolClient,decrypt:(data:Row[],fields:Array<{encrypted:string;plain:string;resource:Binding['resource'];suffix?:string;json?:boolean}>)=>Promise<Row[]>,budget:(value:unknown)=>void){
  const rows=async(sql:string)=>{const result=(await c.query<Row>(sql+' LIMIT 10001')).rows;if(result.length>10000)throw new AppError('EXPORT_TOO_LARGE',413);budget(result);return result;};
  const account=(await rows('SELECT id,email,display_name,role,status,email_verified_at,created_at,updated_at,time_zone AS "timeZone",time_zone_source AS "timeZoneSource" FROM app.users WHERE id=app.current_user_id()'))[0];
  // logo_bytes jamais é selecionado; apenas tamanho e tipo.
  const profile=(await rows('SELECT user_id,created_at,professional_registration,show_crp,public_bio,show_bio,patient_guidance,space_enabled,space_name,welcome_message,accent_theme,accent_hex,site_url,scheduling_url,whatsapp_url,instagram_url,reserved_slugs,branding_updated_at,logo_content_type,octet_length(logo_bytes) AS logo_size_bytes FROM app.psychologist_profiles WHERE user_id=app.current_user_id()'))[0]??null;
  const slug=(await rows('SELECT slug,status,updated_at FROM app.professional_slugs WHERE psychologist_id=app.current_user_id()'))[0]??null;
  const subscription=(await rows('SELECT s.id,p.code AS plan_code,p.name AS plan_name,p.kind AS plan_kind,p.patient_limit AS plan_patient_limit,s.status,s.trial_started_at,s.trial_ends_at,s.current_period_start,s.current_period_end,s.billing_cycle,s.amount,s.currency,s.created_at,s.updated_at FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=app.current_user_id()'))[0]??null;
  // Sem provider_payment_id, checkout, cliente ou qualquer credencial do provedor de pagamento.
  const billingEvents=await rows('SELECT id,provider,status,amount,currency,period_start,period_end,created_at FROM app.billing_events WHERE psychologist_id=app.current_user_id() ORDER BY created_at,id');
  const accountEvents=(await c.query<Row>('SELECT action,resource_type,created_at FROM auth_api.export_own_account_events()')).rows;budget(accountEvents);
  const notificationPreferences=(await c.query<Row>('SELECT kind,enabled FROM auth_api.notification_preferences()')).rows;budget(notificationPreferences);
  const pushDevices=(await c.query<Row>('SELECT id,platform,provider,app_version,registered_at,updated_at,revoked_at FROM auth_api.export_own_push_devices()')).rows;budget(pushDevices);
  const sessions=await rows('SELECT id,created_at,expires_at,(id=nullif(current_setting(\'app.session_id\',true),\'\')::uuid) AS current FROM app.sessions WHERE user_id=app.current_user_id() AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at,id');
  const relationshipRows=await rows('SELECT status,started_at,ended_at,created_at,updated_at FROM app.psychologist_patient_relationships WHERE psychologist_id=app.current_user_id() ORDER BY created_at,id');
  // Índice ordinal local a esta exportação: não há patient_id nem id do vínculo, logo nada correlaciona com a conta de um paciente.
  const relationships=relationshipRows.map((row,index)=>({ordinal:index+1,...row}));
  const count=(values:Row[],key:string)=>{const byStatus:Record<string,number>={};for(const row of values)byStatus[String(row[key])]=(byStatus[String(row[key])]??0)+1;return {total:values.length,byStatus};};
  const invitationRows=await rows('SELECT status FROM app.invitations WHERE psychologist_id=app.current_user_id()');
  const productFeedbackRows=(await c.query<Row>('SELECT * FROM care_api.export_own_product_feedback() LIMIT 10001')).rows;if(productFeedbackRows.length>10000)throw new AppError('EXPORT_TOO_LARGE',413);budget(productFeedbackRows);
  const productFeedback=await decrypt(productFeedbackRows,[{encrypted:'message_encrypted',plain:'message',resource:'product-feedback'}]);
  const photo=await this.photoMetadata(c,'/api/v1/me/professional-photo');
  const logo=profile?.logo_content_type?{available:true as const,contentType:profile.logo_content_type,sizeBytes:profile.logo_size_bytes,updatedAt:profile.branding_updated_at,downloadEndpoint:'/api/v1/me/professional-space/logo',downloadMethod:'GET' as const}:{available:false as const};
  if(profile){delete profile.logo_content_type;delete profile.logo_size_bytes;}
  const exported={subjectRole:'PSYCHOLOGIST' as const,schemaVersion:1 as const,generatedAt:new Date().toISOString(),account,professionalProfile:profile,professionalSpace:{slug},subscription,billingEvents,accountEvents,notificationPreferences,pushDevices,sessions,productFeedback,
   relationships:{...count(relationshipRows,'status'),items:relationships},invitations:count(invitationRows,'status'),
   media:{included:'METADATA_ONLY',requiresActiveAuthentication:true,notes:'Os bytes de foto e logo nao fazem parte deste arquivo; baixe-os pelos endpoints autenticados, com sessao ativa.',photo,logo},
   scope:{patientDataIncluded:false,note:'Contem apenas dados da propria conta profissional. Nenhum dado de pacientes, convites com destinatario ou conteudo clinico e incluido.'}};
  budget(exported);return JSON.parse(JSON.stringify(exported)) as typeof exported;
 }
}
