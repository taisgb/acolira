import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import type { Envelope } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
export type Item={audio_size_bytes:number|null;client_generated_id:string|null;version:number;authored_at:Date;deleted_at:Date|null;id:string;patient_id:string;type:'TEXT'|'AUDIO';text_content_encrypted:Envelope|null;audio_storage_key:string|null;audio_duration_seconds:number|null;created_at:Date;updated_at:Date};
export const columns='audio_size_bytes,client_generated_id,version,authored_at,deleted_at,id,patient_id,type,text_content_encrypted,audio_storage_key,audio_duration_seconds,created_at,updated_at';

/** Queries stay within the same actor transaction; RLS remains authoritative. */
export class SessionItemRepository {
 constructor(private readonly pool: pg.Pool) {}
 private async sharedRead<T>(actor: Identity, patientId: string, read: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  authorize('session-items.read.shared', actor);
  return withIdentity(this.pool, actor, async c => {
   const permission = await c.query<{allowed:boolean}>('SELECT app.can_access_patient($1) AS allowed', [patientId]);
   if (permission.rows[0]?.allowed !== true) throw new AppError('RESOURCE_NOT_FOUND',404);
   return read(c);
  });
 }
 async rows(actor:Identity,patientId:string|null,id:string|null,limit:number,offset:number) {
  authorize('session-items.read',actor);
  return withIdentity(this.pool,actor,async c=>(await c.query<Item>(`SELECT ${columns} FROM app.session_items WHERE deleted_at IS NULL AND ($1::uuid IS NULL OR patient_id=$1) AND ($2::uuid IS NULL OR id=$2) ORDER BY authored_at DESC,id DESC LIMIT $3 OFFSET $4`,[patientId,id,limit,offset])).rows);
 }
 async shared(actor:Identity,patientId:string,limit:number,offset:number): Promise<Item[]> {
  return this.sharedRead(actor,patientId,async c=>{
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items
      WHERE patient_id=$1 AND deleted_at IS NULL
      ORDER BY authored_at DESC,id DESC LIMIT $2 OFFSET $3`,[patientId,limit,offset])).rows;
  });
 }
 async sharedAudio(actor:Identity,patientId:string,id:string): Promise<Item | undefined> {
  return this.sharedRead(actor,patientId,async c=>{
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items
     WHERE id=$1 AND patient_id=$2 AND deleted_at IS NULL`,[id,patientId])).rows[0];
  });
 }
 async sharedAudioStream(actor:Identity,patientId:string,id:string): Promise<Item | undefined> {
  return this.sharedRead(actor,patientId,async c=>{
   return (await c.query<Item>(`SELECT ${columns} FROM app.session_items WHERE id=$1 AND patient_id=$2 AND type='AUDIO' AND deleted_at IS NULL`,[id,patientId])).rows[0];
  });
 }
}
