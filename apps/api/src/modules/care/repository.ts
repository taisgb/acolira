import type { Envelope } from '../../infrastructure/crypto/service.js';
import { z } from 'zod';
import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { HistoryScope,Page,InvitationQuery } from './contracts.js';
import { AppError } from '../../shared/errors.js';
type Outcome={id?:string;code?:string};

const invitationProfessionalSpaceSchema=z.object({
  slug:z.string().regex(/^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/),
  spaceName:z.string().min(1).max(80),
  professionalName:z.string().min(1).max(100),
  registration:z.string().nullable(),
  accentTheme:z.enum(['SAGE','TEAL','BLUE','PLUM','TERRACOTTA','NEUTRAL']),
  logoAvailable:z.boolean(),
}).nullable();
export type InvitationProfessionalSpace=z.infer<typeof invitationProfessionalSpaceSchema>;
export function outcome(value:Outcome):string {
  if(value.code) throw new AppError(value.code,value.code==='RESOURCE_NOT_FOUND'?404:['RELATIONSHIP_ALREADY_ACTIVE','INVITATION_ALREADY_PENDING'].includes(value.code)?409:403);
  if(!value.id) throw new Error('Missing domain result'); return value.id;
}
export class CareRepository {
  constructor(private readonly pool:pg.Pool) {}
  async inspectInvitation(hash:string) {return (await this.pool.query<{result:{state:string;type?:'PATIENT'|'BETA';email?:string;hasAccount?:boolean;senderName?:string|null;expiresAt?:string}}>("SELECT care_api.inspect_invitation($1) - 'suggestedPatientName' AS result",[hash])).rows[0]!.result;}
  async redeemInvitation(identity:Identity,hash:string,id:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{result:Outcome}>('SELECT care_api.redeem_invitation($1,$2) AS result',[hash,id])).rows[0]!.result);}
  async createBetaInvitation(identity:Identity,id:string,email:string,hash:string,job:string,payload:Envelope) {return withIdentity(this.pool,identity,async c=>(await c.query<{result:Outcome}>('SELECT admin_api.create_beta_invitation($1,$2,$3,$4,$5) AS result',[id,email,hash,job,payload])).rows[0]!.result);}
  async user(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query<{email:string;display_name:string;email_verified_at:Date|null}>('SELECT email,display_name,email_verified_at FROM app.users WHERE id=$1',[identity.userId])).rows[0]);}
  async invitationProfessionalSpace(identity:Identity):Promise<InvitationProfessionalSpace> {
    return withIdentity(this.pool,identity,async c=>{
      const slug=(await c.query<{slug:string}>("SELECT slug FROM app.professional_slugs WHERE psychologist_id=$1 AND status='ACTIVE' LIMIT 1",[identity.userId])).rows[0]?.slug;
      if(!slug)return null;
      const value=(await c.query<{result:unknown}>('SELECT billing_api.public_professional_space($1) AS result',[slug])).rows[0]?.result??null;
      return invitationProfessionalSpaceSchema.parse(value);
    });
  }
  async issueVerification(identity:Identity,hash:string,job:string,payload:Envelope,email:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{issued:boolean}>('SELECT care_api.issue_verification_mail($1,$2,$3,$4) AS issued',[hash,job,payload,email])).rows[0]!.issued);}
  async verifyEmail(identity:Identity,hash:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{verified:boolean}>('SELECT care_api.verify_email($1) AS verified',[hash])).rows[0]!.verified);}
  async verifyEmailWithWelcome(identity:Identity,verificationHash:string,job:string,
    markerHash:string,payload:Envelope,email:string) {
    return withIdentity(this.pool,identity,async client=>(await client.query<{verified:boolean}>(
      'SELECT care_api.verify_email_with_welcome($1,$2,$3,$4,$5) AS verified',
      [verificationHash,job,markerHash,payload,email])).rows[0]!.verified);
  }
  async createInvitation(identity:Identity,id:string,email:string,hash:string,job:string,payload:Envelope,recipientName:string|null=null) {return withIdentity(this.pool,identity,async c=>(await c.query<{result:Outcome}>('SELECT care_api.create_named_invitation_mail($1,$2,$3,$4,$5,$6) AS result',[id,email,recipientName,hash,job,payload])).rows[0]!.result);}
  async acceptInvitation(identity:Identity,hash:string,id:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{result:Outcome}>('SELECT care_api.accept_invitation($1,$2) AS result',[hash,id])).rows[0]!.result);}
  async cancelInvitation(identity:Identity,id:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{changed:boolean}>('SELECT care_api.cancel_invitation($1) AS changed',[id])).rows[0]!.changed);}
  async endRelationship(identity:Identity,id:string) {return withIdentity(this.pool,identity,async c=>(await c.query<{changed:boolean}>('SELECT care_api.end_relationship($1) AS changed',[id])).rows[0]!.changed);}
  async consent(identity:Identity,relationship:string,id:string,scope:HistoryScope) {return withIdentity(this.pool,identity,async c=>(await c.query<{changed:boolean}>('SELECT care_api.set_history_consent($1,$2,$3) AS changed',[relationship,id,scope])).rows[0]!.changed);}
  async invitations(identity:Identity,page:Page & Partial<InvitationQuery>) {
    return withIdentity(this.pool,identity,async c=>(await c.query<{id:string;email:string;status:'PENDING'|'ACCEPTED'|'EXPIRED'|'CANCELED';expires_at:Date;created_at:Date;updated_at:Date;patient_id:string|null;recipient_name:string|null}>(`
      WITH latest AS MATERIALIZED (
        SELECT DISTINCT ON (lower(btrim(email))) id,lower(btrim(email)) AS email,suggested_patient_name AS recipient_name,status,expires_at,created_at,accepted_at,updated_at
        FROM app.invitations WHERE psychologist_id=$1
        ORDER BY lower(btrim(email)),created_at DESC,id DESC
      ), current_state AS MATERIALIZED (
        SELECT i.*,care_api.invitation_active_patient(email) AS patient_id FROM latest i
      ), recipients AS (
        SELECT id,email,CASE WHEN patient_id IS NOT NULL THEN COALESCE(
          care_api.linked_patient_full_name(patient_id),recipient_name,
          (SELECT display_name FROM care_api.patient_summary(patient_id))
        ) ELSE recipient_name END AS recipient_name,CASE WHEN patient_id IS NOT NULL THEN 'ACCEPTED'
          WHEN status='PENDING' AND expires_at<=now() THEN 'EXPIRED' ELSE status END AS status,
          expires_at,created_at,patient_id,
          GREATEST(created_at,updated_at,accepted_at,CASE WHEN status IN ('PENDING','EXPIRED') AND expires_at<=now() THEN expires_at END) AS updated_at
        FROM current_state
      ) SELECT * FROM recipients WHERE ($4='ALL' OR status=$4) AND (strpos(email,$5)>0 OR strpos(lower(COALESCE(recipient_name,'') COLLATE "und-x-icu"),$5)>0)
      ORDER BY CASE WHEN $6='OLDEST' THEN updated_at END ASC,CASE WHEN $6<>'OLDEST' THEN updated_at END DESC,email ASC,id DESC
      LIMIT $2 OFFSET $3`,[identity.userId,page.limit,page.offset,page.status??'ALL',(page.search??'').trim().toLowerCase(),page.sort??'RECENT'])).rows);
  }
  async relationships(identity:Identity,page:Page,id:string|null=null) {
    return withIdentity(this.pool,identity,async c=>(await c.query<{id:string;psychologist_id:string;patient_id:string;status:'PENDING'|'ACTIVE'|'ENDED'|'REVOKED';started_at:Date;ended_at:Date|null;history_access_from:Date}>(`SELECT id,psychologist_id,patient_id,status,started_at,ended_at,history_access_from FROM app.psychologist_patient_relationships WHERE (patient_id=$1 OR psychologist_id=$1) AND ($2::uuid IS NULL OR id=$2) ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4`,[identity.userId,id,page.limit,page.offset])).rows);
  }
  async consents(identity:Identity,page:Page) {
    return withIdentity(this.pool,identity,async c=>(await c.query<{id:string;relationship_id:string;scope:HistoryScope;history_access_from:Date;created_at:Date;revoked_at:Date|null}>(`SELECT id,relationship_id,scope,history_access_from,created_at,revoked_at FROM app.consents WHERE patient_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,[identity.userId,page.limit,page.offset])).rows);
  }
  async patients(identity:Identity,page:Page) {
    return withIdentity(this.pool,identity,async c=>(await c.query<{id:string;display_name:string;relationship_id:string}>(`SELECT p.id,p.display_name,r.id AS relationship_id FROM app.psychologist_patient_relationships r CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p WHERE r.psychologist_id=$1 AND r.status='ACTIVE' ORDER BY r.created_at DESC,r.id DESC LIMIT $2 OFFSET $3`,[identity.userId,page.limit,page.offset])).rows);
  }
  async emotions(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query<import('zod').z.infer<typeof import('./contracts.js').emotionView>>(`SELECT e.id,e.code,e.name,e.valence,e.display_order AS "displayOrder",
   COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'name',v.name,'displayOrder',v.display_order) ORDER BY v.display_order,v.code,v.id) FROM app.emotion_variants v WHERE v.emotion_id=e.id AND v.is_active),'[]'::jsonb) AS variants
   FROM app.emotions e WHERE e.is_active ORDER BY e.display_order,e.code,e.id`)).rows);}
  async historicalEmotions(identity:Identity) {return withIdentity(this.pool,identity,async c=>(await c.query<import('zod').z.infer<typeof import('./contracts.js').historicalEmotionView>>(`SELECT e.id,e.code,e.name,e.valence,e.display_order AS "displayOrder",e.is_active AS "isActive",
   COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'name',v.name,'displayOrder',v.display_order,'isActive',v.is_active) ORDER BY v.display_order,v.code,v.id) FROM app.emotion_variants v WHERE v.emotion_id=e.id),'[]'::jsonb) AS variants
   FROM app.emotions e ORDER BY e.display_order,e.code,e.id`)).rows);}
}

