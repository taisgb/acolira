import type pg from 'pg';
import {createHash} from 'node:crypto';
import {synced,checkVersion,checkClientTime,type Creation,type Mutation} from '../../shared/sync.js';
import { v7 } from 'uuid';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { CryptoService,Envelope } from '../../infrastructure/crypto/service.js';
import type { PrivateStorage } from '../../infrastructure/storage/service.js';
import { inspectWav } from '../../infrastructure/storage/audio.js';
import {transcodeWavToM4a,type AudioEncodingConfig} from '../../infrastructure/storage/transcode.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
type Item={audio_size_bytes:number|null;client_generated_id:string|null;version:number;authored_at:Date;deleted_at:Date|null;id:string;patient_id:string;type:'TEXT'|'AUDIO';text_content_encrypted:Envelope|null;audio_storage_key:string|null;audio_duration_seconds:number|null;created_at:Date;updated_at:Date};
const columns='audio_size_bytes,client_generated_id,version,authored_at,deleted_at,id,patient_id,type,text_content_encrypted,audio_storage_key,audio_duration_seconds,created_at,updated_at';
export class SessionItemService {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly storage:PrivateStorage|null,private readonly audioEncoding:AudioEncodingConfig={outputFormat:'wav',ffmpegPath:'ffmpeg'}) {}
 private binding(patientId:string,id:string) {return {resource:'session-item' as const,patientId,id};}
 async capabilities(actor:Identity) {
  authorize('session-items.write',actor);
  return withIdentity(this.pool,actor,async c=>{
   const row=(await c.query<{can_create_audio:boolean}>("SELECT EXISTS(SELECT 1 FROM app.psychologist_patient_relationships WHERE patient_id=$1 AND status='ACTIVE' AND billing_api.has_feature(psychologist_id,'AUDIO_SESSION_ITEMS')) AS can_create_audio",[actor.userId])).rows[0];
   return {canCreateAudio:row?.can_create_audio===true};
  });
 }
 private async current(c:pg.PoolClient,actor:Identity,id:string,deleted=false) {
  const row=(await c.query<Item>(`SELECT ${columns} FROM app.session_items WHERE id=$1 AND patient_id=$2 FOR UPDATE`,[id,actor.userId])).rows[0];
  if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);
  if(row.deleted_at&&!deleted)throw new AppError('RESOURCE_NO_LONGER_AVAILABLE',409);return row;
 }
 async text(actor:Identity,content:string,input:Creation={}) {
  authorize('session-items.write',actor);if(input.authoredAt)checkClientTime(input.authoredAt);
  const row=await synced(this.pool,this.crypto,actor,{resource:'SESSION_ITEM',action:'CREATE',operationId:input.operationId,clientGeneratedId:input.clientGeneratedId,payload:{type:'TEXT',content,clientGeneratedId:input.clientGeneratedId??null,authoredAt:input.authoredAt?new Date(input.authoredAt).toISOString():null}},async c=>{
   const id=v7(),encrypted=await this.crypto.encrypt(content,this.binding(actor.userId,id));
   const value=(await c.query<Item>(`INSERT INTO app.session_items(id,patient_id,type,text_content_encrypted,client_generated_id,authored_at) VALUES($1,$2,'TEXT',$3,$4,COALESCE($5::timestamptz,now())) RETURNING ${columns}`,[id,actor.userId,encrypted,input.clientGeneratedId??null,input.authoredAt??null])).rows[0]!;
   return {id,value};
  },(c,id)=>this.current(c,actor,id));return this.view(row);
 }
 async audio(actor:Identity,bytes:Buffer,input:Creation={}) {
  authorize('session-items.write',actor);if(input.authoredAt)checkClientTime(input.authoredAt);
  // Raw binary only. The digest is inside the encrypted request receipt, never a log.
  // Failed/ambiguous uploads are reconciled by inventory after the 24-hour grace.
  const info=inspectWav(bytes);
   const row=await synced(this.pool,this.crypto,actor,{resource:'SESSION_ITEM',action:'CREATE',operationId:input.operationId,clientGeneratedId:input.clientGeneratedId,payload:{type:'AUDIO',sha256:createHash('sha256').update(bytes).digest('hex'),clientGeneratedId:input.clientGeneratedId??null,authoredAt:input.authoredAt?new Date(input.authoredAt).toISOString():null}},async c=>{
    const allowed=(await c.query("SELECT 1 FROM app.psychologist_patient_relationships WHERE patient_id=$1 AND status='ACTIVE' AND billing_api.has_feature(psychologist_id,'AUDIO_SESSION_ITEMS') LIMIT 1",[actor.userId])).rowCount;
    if(!allowed)throw new AppError('FEATURE_NOT_AVAILABLE',403);
    if(!this.storage)throw new AppError('STORAGE_UNAVAILABLE',503);
    // Encode only after entitlement/storage authorization, before taking the storage advisory lock.
    // Never silently fall back to WAV when AAC was explicitly enabled.
    const output=this.audioEncoding.outputFormat==='m4a'?await transcodeWavToM4a(bytes,this.audioEncoding.ffmpegPath):bytes;
    const id=v7(),key=`session-audio/${v7()}.${this.audioEncoding.outputFormat}`;
    // Serialize the entire upload+commit against the orphan scanner.
    const locked=await c.query<{allowed:boolean}>('SELECT care_api.lock_storage_upload($1) AS allowed',[key]);
    if(!locked.rows[0]?.allowed)throw new AppError('STORAGE_UNAVAILABLE',503);
    await this.storage.put(key,output);
    // Existing DB trigger rechecks entitlement under relationship/professional locks.
    const value=(await c.query<Item>(`INSERT INTO app.session_items(id,patient_id,type,audio_storage_key,audio_duration_seconds,audio_size_bytes,client_generated_id,authored_at) VALUES($1,$2,'AUDIO',$3,$4,$5,$6,COALESCE($7::timestamptz,now())) RETURNING ${columns}`,[id,actor.userId,key,info.duration,output.length,input.clientGeneratedId??null,input.authoredAt??null])).rows[0]!;
    return {id,value};
   },(c,id)=>this.current(c,actor,id));
   return {id:row.id,durationSeconds:row.audio_duration_seconds!,clientGeneratedId:row.client_generated_id,version:row.version,authoredAt:row.authored_at.toISOString(),createdAt:row.created_at.toISOString()};
 }
 private async rows(actor:Identity,patientId:string|null,id:string|null,limit:number,offset:number) {
  authorize('session-items.read',actor);
  return withIdentity(this.pool,actor,async c=>(await c.query<Item>(`SELECT ${columns} FROM app.session_items WHERE deleted_at IS NULL AND ($1::uuid IS NULL OR patient_id=$1) AND ($2::uuid IS NULL OR id=$2) ORDER BY authored_at DESC,id DESC LIMIT $3 OFFSET $4`,[patientId,id,limit,offset])).rows);
 }
 private async view(item:Item) {return {clientGeneratedId:item.client_generated_id,version:item.version,authoredAt:item.authored_at.toISOString(),id:item.id,patientId:item.patient_id,type:item.type,content:item.text_content_encrypted?await this.crypto.decrypt(item.text_content_encrypted,this.binding(item.patient_id,item.id)):null,durationSeconds:item.audio_duration_seconds,createdAt:item.created_at.toISOString(),updatedAt:item.updated_at.toISOString()};}
 async list(actor:Identity,patientId:string,limit:number,offset:number) {
  authorize('session-items.read',actor);
  if(patientId!==actor.userId)throw new AppError('RESOURCE_NOT_FOUND',404);
  const result=[];for(const row of await this.rows(actor,patientId,null,limit,offset))result.push(await this.view(row));return result;
 }
 /** Shared content is available to one authorized psychologist only. RLS is the final boundary. */
 async shared(actor:Identity,patientId:string,limit:number,offset:number) {
  authorize('session-items.read.shared',actor);
  const rows=await withIdentity(this.pool,actor,async c=>{
   const permission=await c.query<{allowed:boolean}>('SELECT app.can_access_patient($1) AS allowed',[patientId]);
   if(permission.rows[0]?.allowed!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items
      WHERE patient_id=$1 AND deleted_at IS NULL
      ORDER BY authored_at DESC,id DESC LIMIT $2 OFFSET $3`,[patientId,limit,offset])).rows;
  });
  const items=[];
  for(const row of rows) {
   const item=await this.view(row);
   items.push({id:item.id,type:item.type,content:item.content,durationSeconds:item.durationSeconds,authoredAt:item.authoredAt,createdAt:item.createdAt});
  }
  return items;
 }
 /** Audio URLs are short-lived. Revalidate relationship and RLS on each request. */
 async sharedAudio(actor:Identity,patientId:string,id:string) {
  authorize('session-items.read.shared',actor);
  const row=await withIdentity(this.pool,actor,async c=>{
   const permission=await c.query<{allowed:boolean}>('SELECT app.can_access_patient($1) AS allowed',[patientId]);
   if(permission.rows[0]?.allowed!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items
     WHERE id=$1 AND patient_id=$2 AND deleted_at IS NULL`,[id,patientId])).rows[0];
  });
  if(!row?.audio_storage_key)throw new AppError('RESOURCE_NOT_FOUND',404);
  if(!this.storage)throw new AppError('STORAGE_UNAVAILABLE',503);
  return {url:await this.storage.download(row.audio_storage_key),expiresIn:60 as const};
 }

 private async authorizedAudioStream(row:Item|undefined) {
  if(!row?.audio_storage_key)throw new AppError('RESOURCE_NOT_FOUND',404);
  const storage=this.storage;
  if(!storage?.openAudio)throw new AppError('STORAGE_UNAVAILABLE',503);
  try {
   const stream=await storage.openAudio(row.audio_storage_key);
   if(stream.size!==row.audio_size_bytes) {
    stream.body.destroy();throw new Error('Stored size mismatch');
   }
   return {...stream,contentType:row.audio_storage_key.endsWith('.m4a')?'audio/mp4' as const:'audio/wav' as const};
  } catch {throw new AppError('STORAGE_UNAVAILABLE',503);}
 }
 async ownAudioStream(actor:Identity,id:string){
  const row=(await this.rows(actor,null,id,1,0))[0];
  return this.authorizedAudioStream(row);
 }
 async sharedAudioStream(actor:Identity,patientId:string,id:string){
  authorize('session-items.read.shared',actor);
  const row=await withIdentity(this.pool,actor,async c=>{
   const permission=await c.query<{allowed:boolean}>('SELECT app.can_access_patient($1) AS allowed',[patientId]);
   if(permission.rows[0]?.allowed!==true)throw new AppError('RESOURCE_NOT_FOUND',404);
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items WHERE id=$1 AND patient_id=$2 AND type='AUDIO' AND deleted_at IS NULL`,[id,patientId])).rows[0];
  });
  return this.authorizedAudioStream(row);
 }
 async get(actor:Identity,id:string) {const row=(await this.rows(actor,null,id,1,0))[0];if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return this.view(row);}
 async update(actor:Identity,id:string,content:string,input:Mutation={}) {
  authorize('session-items.write',actor);
  const row=await synced(this.pool,this.crypto,actor,{resource:'SESSION_ITEM',action:'UPDATE',operationId:input.operationId,payload:{id,content,expectedVersion:input.expectedVersion}},async c=>{
   const current=await this.current(c,actor,id);if(current.type!=='TEXT')throw new AppError('RESOURCE_NOT_FOUND',404);checkVersion(current,input);
   const encrypted=await this.crypto.encrypt(content,this.binding(actor.userId,id));
   const value=(await c.query<Item>(`UPDATE app.session_items SET text_content_encrypted=$3 WHERE id=$1 AND patient_id=$2 AND version=$4 AND deleted_at IS NULL RETURNING ${columns}`,[id,actor.userId,encrypted,current.version])).rows[0]!;
   return {id,value};
  },(c,id)=>this.current(c,actor,id));return this.view(row);
 }
 async download(actor:Identity,id:string) {
  const row=(await this.rows(actor,null,id,1,0))[0];if(!row?.audio_storage_key)throw new AppError('RESOURCE_NOT_FOUND',404);
  if(!this.storage)throw new AppError('STORAGE_UNAVAILABLE',503);return {url:await this.storage.download(row.audio_storage_key),expiresIn:60 as const};
 }
 async remove(actor:Identity,id:string,input:Mutation={}) {
  authorize('session-items.write',actor);
  await synced(this.pool,this.crypto,actor,{resource:'SESSION_ITEM',action:'DELETE',operationId:input.operationId,payload:{id,expectedVersion:input.expectedVersion}},async c=>{
   const row=await this.current(c,actor,id,true);checkVersion(row,input,true);
   if(!row.deleted_at)await c.query('UPDATE app.session_items SET deleted_at=clock_timestamp() WHERE id=$1 AND patient_id=$2 AND version=$3',[id,actor.userId,row.version]);
   return {id,value:true};
  },async(c,id)=>{await this.current(c,actor,id,true);return true;});
 }
}
