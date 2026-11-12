import type pg from 'pg';
import { v7 } from 'uuid';
import { z } from 'zod';
import { CryptoService } from '../../infrastructure/crypto/service.js';
import type { EmailDelivery } from '../../infrastructure/email/service.js';
import { PasswordService } from '../auth/passwords.js';
import { emailSchema,passwordSchema } from '../auth/contracts.js';
import { hashRefreshToken,newRefreshToken } from '../auth/tokens.js';
import { AppError } from '../../shared/errors.js';
const token=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const recoveryRequest=z.strictObject({email:emailSchema});
export const recoveryConfirm=z.strictObject({token,newPassword:passwordSchema});
const message=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('reset-password'),to:emailSchema,token,adminRecovery:z.literal(true).optional()}),
 z.strictObject({kind:z.literal('password-changed'),to:emailSchema,token:z.literal(''),adminRecovery:z.literal(true).optional()}),
]);
const binding=(id:string)=>({resource:'recovery-email' as const,patientId:id,id});
export class PasswordRecoveryService {
 private constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly email:EmailDelivery,private readonly passwords:PasswordService){}
 static async create(pool:pg.Pool,crypto:CryptoService,email:EmailDelivery){return new PasswordRecoveryService(pool,crypto,email,await PasswordService.create());}
 async request(input:{email:string},admin=false){
  const {email}=recoveryRequest.parse(input),id=v7(),token=newRefreshToken();
  // Identical path for every syntactically valid address. No account lookup or SMTP here.
  const encrypted=await this.crypto.encrypt(JSON.stringify({to:email,kind:'reset-password',token,...(admin?{adminRecovery:true}:{})}),binding(id));
  await this.pool.query(admin?'SELECT auth_api.request_admin_recovery($1,$2,$3)':'SELECT auth_api.request_recovery($1,$2,$3)',[hashRefreshToken(email),id,encrypted]);
 }
 async confirm(input:{token:string;newPassword:string},admin=false){
  const parsed=recoveryConfirm.parse(input),hash=hashRefreshToken(parsed.token);
  const passwordHash=await this.passwords.hash(parsed.newPassword);
  const target=(await this.pool.query<{email:string}>(admin?'SELECT * FROM auth_api.admin_recovery_target($1)':'SELECT * FROM auth_api.recovery_target($1)',[hash])).rows[0];
  if(!target)throw new AppError('INVALID_RECOVERY_TOKEN',400);
  const notice=v7(),encrypted=await this.crypto.encrypt(JSON.stringify({to:target.email,kind:'password-changed',token:'',...(admin?{adminRecovery:true}:{})}),binding(notice));
  if(!(await this.pool.query<{result:boolean}>(admin?'SELECT auth_api.confirm_admin_recovery($1,$2,$3,$4) AS result':'SELECT auth_api.confirm_recovery($1,$2,$3,$4) AS result',[hash,passwordHash,notice,encrypted])).rows[0]?.result)throw new AppError('INVALID_RECOVERY_TOKEN',400);
 }
 /** Internal worker entrypoint; intentionally absent from HTTP/OpenAPI. */
 async deliverOne():Promise<'EMPTY'|'DELIVERED'|'SKIPPED'|'RETRY'>{
  const claim=v7();const job=(await this.pool.query<{id:string;kind:string;payload_encrypted:unknown}>('SELECT * FROM auth_api.claim_recovery($1)',[claim])).rows[0];if(!job)return 'EMPTY';
  try{
   const mail=message.parse(JSON.parse(await this.crypto.decrypt(job.payload_encrypted,binding(job.id))));
   if(mail.kind!==job.kind)throw new Error('Message binding mismatch');
   const allowed=(await this.pool.query<{allowed:boolean}>('SELECT auth_api.prepare_recovery($1,$2,$3,$4) AS allowed',[job.id,claim,mail.to,hashRefreshToken(mail.token)])).rows[0]?.allowed;
   if(!allowed)return 'SKIPPED';
   await this.email.send(mail);
   await this.pool.query('SELECT auth_api.finish_recovery($1,$2,true)',[job.id,claim]);return 'DELIVERED';
  }catch{await this.pool.query('SELECT auth_api.finish_recovery($1,$2,false)',[job.id,claim]);return 'RETRY';}
 }
}
/** Single in-process loop; multiple API instances coordinate through DB leases. */
export function startRecoveryDelivery(service:Pick<PasswordRecoveryService,'deliverOne'>,onFailure:()=>void){
 let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,running:Promise<void>=Promise.resolve();
 const tick=()=>{running=(async()=>{try{const result=await service.deliverOne();if(result==='RETRY')onFailure();}catch{onFailure();}finally{if(!stopped)timer=setTimeout(tick,5000).unref();}})();};
 timer=setTimeout(tick,5000).unref();
 return async()=>{stopped=true;if(timer)clearTimeout(timer);await running;};
}
