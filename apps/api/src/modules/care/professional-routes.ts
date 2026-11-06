import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { authorize } from '../../security/policies.js';
import { errorResponses } from '../auth/contracts.js';
import type { EntitlementService } from '../entitlements/service.js';
import type { ProfessionalDashboardRepository } from '../care/dashboard.js';
import type { ProfessionalPatientListRepository } from '../care/patient-list-overview.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
export function careRoutes(instance: FastifyInstance, service: () => { entitlements: EntitlementService; dashboard: ProfessionalDashboardRepository; patientList: ProfessionalPatientListRepository }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
app.get('/api/v1/psychologist/dashboard', {
    schema: {tags: ['Psychologist'], summary: 'Own active patients and consent-scoped emotional activity',
      response: {200: z.strictObject({
        patientCount: z.number().int().nonnegative(),
        pendingInvitationCount: z.number().int().nonnegative(),
        recordCount24Hours: z.number().int().nonnegative(),
        assignedToolCount: z.number().int().nonnegative(),
        recordCount30Days: z.number().int().nonnegative(),
        patients: z.array(z.strictObject({id:z.uuid(),displayName:z.string(),lastRecordedAt:z.iso.datetime().nullable(),recordsThisWeek:z.number().int().nonnegative()})),
        daily: z.array(z.strictObject({date:z.iso.date(),recordCount:z.number().int().nonnegative(),meanIntensity:z.number().min(1).max(5)})),
        recent: z.array(z.strictObject({id:z.uuid(),patientId:z.uuid(),patientName:z.string(),emotionName:z.string(),emotionCode:z.string(),intensity:z.number().int().min(1).max(5),occurredAt:z.iso.datetime()})),
      }), ...errorResponses}},
  }, async req => {
    const actor = identity(req);
    await service().entitlements.requireAccess(actor);
    return service().dashboard.overview(actor);
  });
const patientListOverviewQuery = z.strictObject({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10000).default(0),
    search: z.string().trim().max(100).default(''),
    activity: z.enum(['ALL','WITH_RECORDS','WITHOUT_RECORDS']).default('ALL'),
    sort: z.enum(['RECENT','NAME','FREQUENCY']).default('RECENT'),
  });
  app.get('/api/v1/psychologist/patients/overview', {
    schema: {tags: ['Psychologist'], summary: 'Consent-scoped per-patient activity and emotion distribution (30 days)',
      querystring: patientListOverviewQuery,
      response: {200: z.strictObject({
        total: z.number().int().nonnegative(),
        counts: z.strictObject({all: z.number().int().nonnegative(), withRecords: z.number().int().nonnegative(), withoutRecords: z.number().int().nonnegative()}),
        patients: z.array(z.strictObject({
          id: z.uuid(), relationshipId: z.uuid(), displayName: z.string(),
          lastRecordedAt: z.iso.datetime().nullable(),
          recordsThisWeek: z.number().int().nonnegative(),
          records30Days: z.number().int().nonnegative(),
          dailyCounts: z.array(z.number().int().nonnegative()).length(7),
          topEmotions: z.array(z.strictObject({
            code: z.string(), name: z.string(), count: z.number().int().nonnegative(),
          })).max(3),
        })),
      }), ...errorResponses}},
  }, async req => {
    const actor = identity(req);
    authorize('clinical.read', actor);
    await service().entitlements.requireAccess(actor);
    return service().patientList.list(actor, req.query);
  });
}
