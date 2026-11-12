import {v7} from 'uuid';
import {z} from 'zod';
import type pg from 'pg';
import type {Identity} from '../../security/authentication.js';
import type {CryptoService} from '../../infrastructure/crypto/service.js';
import type {EmailDelivery} from '../../infrastructure/email/service.js';
import {hashRefreshToken} from '../auth/tokens.js';
const professionalSpaceSchema=z.strictObject({slug:z.string().regex(/^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/),spaceName:z.string().min(1).max(80),professionalName:z.string().min(1).max(100),registration:z.string().max(80).nullable(),accentTheme:z.enum(['SAGE','TEAL','BLUE','PLUM','TERRACOTTA','NEUTRAL']),logoAvailable:z.boolean()});
const schema=z.strictObject({to:z.email(),kind:z.enum(['verify-email','invitation','welcome']),recipientRole:z.enum(['PATIENT','PSYCHOLOGIST']).optional(),token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),invitationType:z.enum(['PATIENT','BETA']).optional(),senderName:z.string().max(100).optional(),professionalSpace:professionalSpaceSchema.optional(),expiresAt:z.iso.datetime().optional()});
type Message=z.infer<typeof schema>;
const binding=(id:string,userId:string)=>({resource:'care-email' as const,patientId:userId,id});
export class CareMailService {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly email:EmailDelivery){}
 private onboardingEnabled=false;
 enableOnboarding():void {this.onboardingEnabled=true;}
 isOnboardingEnabled():boolean {return this.onboardingEnabled;}
 encrypt(identity:Identity,id:string,message:Message){return this.crypto.encrypt(JSON.stringify(schema.parse(message)),binding(id,identity.userId));}
 async deliverOne():Promise<'EMPTY'|'DELIVERED'|'SKIPPED'|'RETRY'|'FAILED'|'EXPIRED'|'CANCELED'>{
  const claim=v7(),job=(await this.pool.query<{id:string;user_id:string;kind:string;payload_encrypted:unknown}>('SELECT * FROM care_api.claim_mail($1)',[claim])).rows[0];if(!job)return 'EMPTY';
  let success=false;
  try{
   const message=schema.parse(JSON.parse(await this.crypto.decrypt(job.payload_encrypted,binding(job.id,job.user_id))));if(message.kind!==job.kind)throw Error('Mail binding mismatch');
   if(message.kind==='welcome' && !message.recipientRole)throw Error('Missing welcome recipient role');
   if(!(await this.pool.query<{ok:boolean}>('SELECT care_api.prepare_mail($1,$2,$3,$4) AS ok',[job.id,claim,message.to,hashRefreshToken(message.token)])).rows[0]?.ok)return 'SKIPPED';
   await this.email.send(message);success=true;
  }catch{/* Persist only the outcome, never SMTP errors or recipient/token contents. */}
  const result=(await this.pool.query<{result:'PENDING'|'DELIVERED'|'SKIPPED'|'FAILED'|'EXPIRED'|'CANCELED'}>('SELECT care_api.finish_mail($1,$2,$3) AS result',[job.id,claim,success])).rows[0]!.result;
  return result==='PENDING'?'RETRY':result;
 }
}
