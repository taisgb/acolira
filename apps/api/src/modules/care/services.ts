import { CareMailService } from './mail.js';
import type pg from 'pg';
import type { Config } from '../../config/env.js';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import type { EmailDelivery } from '../../infrastructure/email/service.js';
import { EntitlementService } from '../entitlements/service.js';
import { CareRepository } from './repository.js';
import { InvitationService } from '../invitations/service.js';
import { RelationshipService } from '../relationships/service.js';
import { EmailVerificationService } from '../users/verification.js';
import { RecordRepository } from '../emotional-records/repository.js';
import { EmotionalRecordService } from '../emotional-records/service.js';
import { ProfessionalDashboardRepository } from './dashboard.js';
import { ProfessionalHomeFocusRepository } from './home-focus.js';
import { ProfessionalAttentionRepository } from './attention.js';
import { ProfessionalCareOverviewRepository } from './professional-care-overview.js';
import { UserTimeZoneService } from '../users/time-zone.js';
import { ProfessionalPatientListRepository } from './patient-list-overview.js';
export function createCareServices(pool:pg.Pool,config:Config,crypto:CryptoService,email:EmailDelivery) {
  const entitlements=new EntitlementService(pool,config);const repository=new CareRepository(pool);
  const mail=new CareMailService(pool,crypto,email);
  return {repository,entitlements,mail,dashboard:new ProfessionalDashboardRepository(pool,config.ACTIVITY_TIME_ZONE),homeFocus:new ProfessionalHomeFocusRepository(pool,config.ACTIVITY_TIME_ZONE),attention:new ProfessionalAttentionRepository(pool,config.ACTIVITY_TIME_ZONE),careOverview:new ProfessionalCareOverviewRepository(pool),patientList:new ProfessionalPatientListRepository(pool,config.ACTIVITY_TIME_ZONE),verification:new EmailVerificationService(repository,mail),invitations:new InvitationService(repository,mail,entitlements),relationships:new RelationshipService(repository,entitlements),records:new EmotionalRecordService(new RecordRepository(pool,config.ACTIVITY_TIME_ZONE),crypto,entitlements),timeZones:new UserTimeZoneService(pool)};
}
export type CareServices=ReturnType<typeof createCareServices>;

