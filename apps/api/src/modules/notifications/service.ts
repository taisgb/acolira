import type pg from 'pg';
import type {Identity} from '../../security/authentication.js';
import {withIdentity} from '../../infrastructure/database/transaction.js';
import {AppError} from '../../shared/errors.js';
export type NotificationKind='LINK_ACCEPTED'|'ACTIVITY_COMPLETED'|'GOAL_CHECKIN';
type NoticeRow={id:string;kind:NotificationKind;created_at:Date;read_at:Date|null};
export class ProfessionalNotificationService {
 constructor(private readonly pool:pg.Pool){}
 private authorize(identity:Identity){if(identity.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);}
 async available(identity:Identity){
  this.authorize(identity);
  const row=(await this.pool.query<{available:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='auth_api' AND p.proname='assert_professional_push_ready') AS available")).rows[0];
  return row?.available===true;
 }
 private async ready(identity:Identity){if(!await this.available(identity))throw new AppError('NOTIFICATIONS_UNAVAILABLE',503);}
 async preferences(identity:Identity){
  if(!await this.available(identity))return {available:false,preferences:[]};
  const rows=await withIdentity(this.pool,identity,async c=>(await c.query<{kind:NotificationKind;enabled:boolean}>('SELECT * FROM auth_api.notification_preferences()')).rows);
  return {available:true,preferences:rows};
 }
 async update(identity:Identity,kind:NotificationKind,enabled:boolean){
  await this.ready(identity);
  const ok=await withIdentity(this.pool,identity,async c=>(await c.query<{ok:boolean}>('SELECT auth_api.set_notification_preference($1,$2) AS ok',[kind,enabled])).rows[0]?.ok);
  if(!ok)throw new AppError('ACCESS_DENIED',403);
 }
 async list(identity:Identity,before?:string,beforeId?:string){
  await this.ready(identity);
  const rows=await withIdentity(this.pool,identity,async c=>(await c.query<NoticeRow>('SELECT * FROM auth_api.list_professional_notifications($1,$2)',[before??null,beforeId??null])).rows);
  const items=rows.map(r=>({id:r.id,kind:r.kind,createdAt:r.created_at.toISOString(),readAt:r.read_at?.toISOString()??null,message:'Há uma atualização no seu espaço de acompanhamento.'}));
  const last=items.at(-1);
  return {items,next:items.length===20&&last?{before:last.createdAt,beforeId:last.id}:null};
 }
 async read(identity:Identity,id:string){
  await this.ready(identity);
  const ok=await withIdentity(this.pool,identity,async c=>(await c.query<{ok:boolean}>('SELECT auth_api.read_professional_notification($1) AS ok',[id])).rows[0]?.ok);
  if(!ok)throw new AppError('RESOURCE_NOT_FOUND',404);
 }

 // Exact unread count: private professional notices + newly captured emotional events.
 // Read inside the session-scoped transaction; no patient content leaves the DB.
 async unreadCount(identity:Identity){
  this.authorize(identity);
  const row=await withIdentity(this.pool,identity,async c=>(await c.query<{count:string}>(
   'SELECT auth_api.professional_unread_updates_count()::text AS count')).rows[0]);
  return {count:Number(row?.count??0)};
 }
 async emotionList(identity:Identity,before?:string,beforeId?:string){
  this.authorize(identity);
  type Row={id:string;record_id:string;patient_id:string;patient_name:string;emotion_name:string;created_at:Date;occurred_at:Date;read_at:Date|null};
  const rows=await withIdentity(this.pool,identity,async c=>(await c.query<Row>(
   'SELECT * FROM auth_api.list_professional_emotion_updates($1,$2)',[before??null,beforeId??null])).rows);
  const items=rows.map(r=>({id:r.id,recordId:r.record_id,patientId:r.patient_id,patientName:r.patient_name,
   emotionName:r.emotion_name,createdAt:r.created_at.toISOString(),occurredAt:r.occurred_at.toISOString(),readAt:r.read_at?.toISOString()??null}));
  const last=items.at(-1);
  return {items,next:items.length===20&&last?{before:last.createdAt,beforeId:last.id}:null};
 }
 async emotionRead(identity:Identity,id:string){
  this.authorize(identity);
  const ok=await withIdentity(this.pool,identity,async c=>(await c.query<{ok:boolean}>(
   'SELECT auth_api.read_professional_emotion_update($1) AS ok',[id])).rows[0]?.ok);
  if(!ok)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
 async sessionList(identity:Identity,before?:string,beforeId?:string){
  this.authorize(identity);
  type Row={id:string;item_id:string;patient_id:string;patient_name:string;item_type:'TEXT'|'AUDIO';created_at:Date;authored_at:Date;read_at:Date|null};
  const rows=await withIdentity(this.pool,identity,async c=>(await c.query<Row>(
   'SELECT * FROM auth_api.list_professional_session_updates($1,$2)',[before??null,beforeId??null])).rows);
  const items=rows.map(r=>({id:r.id,itemId:r.item_id,patientId:r.patient_id,patientName:r.patient_name,
   type:r.item_type,createdAt:r.created_at.toISOString(),authoredAt:r.authored_at.toISOString(),readAt:r.read_at?.toISOString()??null}));
  const last=items.at(-1);
  return {items,next:items.length===20&&last?{before:last.createdAt,beforeId:last.id}:null};
 }
 async sessionRead(identity:Identity,id:string){
  this.authorize(identity);
  const ok=await withIdentity(this.pool,identity,async c=>(await c.query<{ok:boolean}>(
   'SELECT auth_api.read_professional_session_update($1) AS ok',[id])).rows[0]?.ok);
  if(!ok)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
 async emotionRecordRead(identity:Identity,recordId:string){
  this.authorize(identity);
  const ok=await withIdentity(this.pool,identity,async c=>(await c.query<{ok:boolean}>(
   'SELECT auth_api.read_professional_emotional_record($1) AS ok',[recordId])).rows[0]?.ok);
  if(!ok)throw new AppError('RESOURCE_NOT_FOUND',404);
 }
}
