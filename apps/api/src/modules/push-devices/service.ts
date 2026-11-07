import { createHash } from 'node:crypto';
import type pg from 'pg';
import { v7 } from 'uuid';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { PushRegistration } from './contracts.js';

export class PushDeviceService {
  constructor(private readonly pool:pg.Pool,private readonly crypto:CryptoService,readonly deliveryEnabled=false,readonly professionalDeliveryEnabled=false) {}
  // PreferÃªncias pessoais sÃ£o separadas das opÃ§Ãµes da psicÃ³loga.
  async patientPreferences(identity:Identity,sessionId:string) {
    if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
    const result=await this.pool.query<{available:boolean}>(
      "SELECT to_regprocedure('auth_api.patient_push_preferences()') IS NOT NULL AS available"
    );
    if(result.rows[0]?.available!==true)return {available:false,preferences:[]};
    const preferences=await withIdentity(this.pool,{...identity,sessionId},async client=>
      (await client.query<{kind:'GOAL'|'ACTIVITY'|'INVITATION';enabled:boolean}>(
        'SELECT * FROM auth_api.patient_push_preferences()'
      )).rows
    );
    return {available:true,preferences};
  }

  async updatePatientPreference(identity:Identity,sessionId:string,kind:'GOAL'|'ACTIVITY'|'INVITATION',enabled:boolean) {
    if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);
    const result=await this.pool.query<{available:boolean}>(
      "SELECT to_regprocedure('auth_api.set_patient_push_preference(text,boolean)') IS NOT NULL AS available"
    );
    if(result.rows[0]?.available!==true)throw new AppError('NOTIFICATIONS_UNAVAILABLE',503);
    const updated=await withIdentity(this.pool,{...identity,sessionId},async client=>
      (await client.query<{ok:boolean}>(
        'SELECT auth_api.set_patient_push_preference($1,$2) AS ok',[kind,enabled]
      )).rows[0]?.ok
    );
    if(updated!==true)throw new AppError('ACCESS_DENIED',403);
  }

  async register(identity:Identity,sessionId:string,input:PushRegistration) {
    authorize('session.manage',identity);
    if(identity.role==='ADMIN')throw new AppError('ACCESS_DENIED',403);
    const id=v7();
    const tokenHash=createHash('sha256').update(input.token).digest('hex');
    const tokenEncrypted=await this.crypto.encrypt(input.token,{resource:'push-token',patientId:identity.userId,id:input.installationId});
    const trusted={...identity,sessionId};
    return withIdentity(this.pool,trusted,async client=>{
      const row=(await client.query<{id:string;registered_at:Date}>('SELECT * FROM auth_api.register_push_device($1,$2,$3,$4,$5,$6,$7)',[id,input.installationId,input.platform,input.provider,tokenHash,tokenEncrypted,input.appVersion])).rows[0];
      if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);
      return {id:row.id,installationId:input.installationId,platform:input.platform,provider:input.provider,registeredAt:row.registered_at.toISOString()};
    });
  }
  async revoke(identity:Identity,sessionId:string,installationId:string) {
    authorize('session.manage',identity);
    if(identity.role==='ADMIN')throw new AppError('ACCESS_DENIED',403);
    const trusted={...identity,sessionId};
    await withIdentity(this.pool,trusted,async client=>{
      const revoked=(await client.query<{revoked:boolean}>('SELECT auth_api.revoke_push_device($1) AS revoked',[installationId])).rows[0]?.revoked;
      if(!revoked)throw new AppError('RESOURCE_NOT_FOUND',404);
    });
  }
}
