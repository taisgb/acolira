import type pg from 'pg';
import type { Config } from '../../config/env.js';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
export type Entitlements={SELF_GUIDED_TOOLS:boolean;THERAPEUTIC_LIBRARY:boolean;CUSTOM_THERAPEUTIC_TOOLS:boolean;EMOTIONAL_RECORDS:boolean;EMOTIONAL_HISTORY:boolean;TEXT_SESSION_ITEMS:boolean;AUDIO_SESSION_ITEMS:boolean;ADVANCED_ANALYTICS:boolean;PDF_REPORTS:boolean;PROFESSIONAL_SUBDOMAIN:boolean;PROFESSIONAL_SPACE:boolean;CUSTOM_SPACE_COLOR?:boolean;ADVANCED_REPORTS:boolean;CARE_GOALS?:boolean;PATIENT_LIMIT:number};
export class EntitlementService {
  constructor(private readonly pool:pg.Pool,private readonly config:Pick<Config,'TRIAL_DAYS'|'TRIAL_PATIENT_LIMIT'>) {}
  async ensure(identity:Identity) {authorize('clinical.read',identity);await withIdentity(this.pool,identity,c=>c.query('SELECT care_api.ensure_trial($1,$2)',[this.config.TRIAL_DAYS,this.config.TRIAL_PATIENT_LIMIT]));}
  async get(identity:Identity):Promise<Entitlements> {await this.ensure(identity);return withIdentity(this.pool,identity,async c=>(await c.query<{result:Entitlements}>('SELECT billing_api.entitlements() AS result')).rows[0]!.result);}
  async hasFeature(identity:Identity,feature:Exclude<keyof Entitlements,'PATIENT_LIMIT'>) {return Boolean((await this.get(identity))[feature]);}
  async requireAccess(identity:Identity) {
    if(await this.hasFeature(identity,'EMOTIONAL_HISTORY'))return;
    const verified=await withIdentity(this.pool,identity,async c=>(await c.query<{verified:boolean}>('SELECT email_verified_at IS NOT NULL AS verified FROM app.users WHERE id=$1',[identity.userId])).rows[0]?.verified);
    if(verified===false)throw new AppError('EMAIL_NOT_VERIFIED',403);
    throw new AppError('SUBSCRIPTION_INACTIVE',403);
  }
}
