import type pg from 'pg';
import { v7 } from 'uuid';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { FeedbackSubmission } from './contracts.js';

export class FeedbackService {
 constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService) {}
 async submit(identity:Identity,input:FeedbackSubmission) {
  authorize('feedback.submit',identity);
  const id=v7();
  const encrypted=await this.crypto.encrypt(input.message,{resource:'product-feedback',patientId:identity.userId,id});
  try {
   const createdAt=await withIdentity(this.pool,identity,async c=>{
    const result=await c.query<{created_at:Date}>('SELECT care_api.create_product_feedback($1,$2,$3,$4,$5,$6) AS created_at',[
     id,input.category,encrypted,input.route??null,input.clientVersion??null,input.contactAllowed,
    ]);
    return result.rows[0]?.created_at;
   });
   if(!createdAt)throw new AppError('FEEDBACK_NOT_CREATED',500);
   return {id,status:'NEW' as const,createdAt:createdAt.toISOString()};
  } catch(error) {
   if((error as {code?:string}).code==='42501')throw new AppError('ACCESS_DENIED',403);
   throw error;
  }
 }
}
