import type pg from 'pg';
import { v7 } from 'uuid';
import { z } from 'zod';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { PasswordService } from '../auth/passwords.js';
import { emailSchema,passwordSchema } from '../auth/contracts.js';
import { hashRefreshToken,newRefreshToken } from '../auth/tokens.js';
import { AppError } from '../../shared/errors.js';

const token=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const accountRecoveryRequest=z.strictObject({email:emailSchema});
// Exatamente uma das duas formas: senha atual OU nova senha (mesma politica do cadastro e da troca de senha).
export const accountRecoveryConfirm=z.union([
 z.strictObject({token,currentPassword:z.string().min(1).max(128)}),
 z.strictObject({token,newPassword:passwordSchema}),
]);
export type AccountRecoveryConfirm=z.infer<typeof accountRecoveryConfirm>;
// Mesmo recurso/AAD do AccountService: o e-mail sai pela fila de avisos de conta existente.
const binding=(id:string,userId:string)=>({resource:'account-email' as const,patientId:userId,id});
const invalid=()=>new AppError('INVALID_ACCOUNT_RECOVERY',400);

export class AccountRecoveryService {
 private constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,private readonly passwords:PasswordService){}
 static async create(pool:pg.Pool,crypto:CryptoService){return new AccountRecoveryService(pool,crypto,await PasswordService.create());}
 /** Mesmo trabalho e mesmo resultado para qualquer e-mail: a elegibilidade nunca aparece na resposta. */
 async request(input:{email:string}):Promise<void>{
  const {email}=accountRecoveryRequest.parse(input),token=newRefreshToken(),job=v7();
  const target=(await this.pool.query<{user_id:string;request_id:string}>('SELECT * FROM auth_api.request_account_recovery($1,$2,$3)',
   [email,hashRefreshToken('account-recovery:'+email),hashRefreshToken(token)])).rows[0];
  const encrypted=await this.crypto.encrypt(JSON.stringify({to:email,kind:'account-recovery',token}),binding(job,target?.user_id??v7()));
  await this.pool.query('SELECT auth_api.queue_account_recovery_mail($1,$2,$3) AS queued',[target?.request_id??v7(),job,encrypted]);
 }
 async confirm(input:AccountRecoveryConfirm):Promise<void>{
  const parsed=accountRecoveryConfirm.parse(input),hash=hashRefreshToken(parsed.token),withCurrent='currentPassword' in parsed;
  // Custo constante: sempre ha uma operacao Argon2, haja ou nao um token valido.
  const newHash=withCurrent?null:await this.passwords.hash(parsed.newPassword);
  const target=(await this.pool.query<{user_id:string;email:string;password_hash:string;locked:boolean}>('SELECT * FROM auth_api.account_recovery_target($1)',[hash])).rows[0];
  let expected:string|null=null;
  if(withCurrent){
   const matched=await this.passwords.verify(target?.password_hash,parsed.currentPassword);
   if(!target||target.locked)throw invalid();
   if(!matched){await this.pool.query('SELECT auth_api.record_account_recovery_failure($1)',[hash]);throw invalid();}
   expected=target.password_hash;
  }
  if(!target)throw invalid();
  const notice=v7(),payload=await this.crypto.encrypt(JSON.stringify({to:target.email,kind:withCurrent?'account-restored':'account-restored-password-reset',token:''}),binding(notice,target.user_id));
  const restored=(await this.pool.query<{ok:boolean}>('SELECT auth_api.confirm_account_recovery($1,$2,$3,$4,$5) AS ok',[hash,expected,newHash,notice,payload])).rows[0]?.ok;
  if(!restored)throw invalid();
 }
}
