import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { authorize } from '../../security/policies.js';
import { errorResponses } from '../auth/contracts.js';
import type { EntitlementService } from '../entitlements/service.js';
import type { ProfessionalDashboardRepository } from '../care/dashboard.js';
import type { ProfessionalHomeFocusRepository } from '../care/home-focus.js';
import type { ProfessionalAttentionRepository } from '../care/attention.js';
import type { ProfessionalPatientListRepository } from '../care/patient-list-overview.js';
import { authenticatedIdentity as identity } from '../../security/authentication.js';
import { AppError } from '../../shared/errors.js';
export function careRoutes(instance: FastifyInstance, service: () => { entitlements: EntitlementService; dashboard: ProfessionalDashboardRepository; homeFocus: ProfessionalHomeFocusRepository; attention: ProfessionalAttentionRepository; patientList: ProfessionalPatientListRepository }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
app.get('/api/v1/psychologist/dashboard', {
    schema: {tags: ['Psychologist'], summary: 'Own active patients and consent-scoped emotional activity',
      response: {200: z.strictObject({
        patientCount: z.number().int().nonnegative(),
        pendingInvitationCount: z.number().int().nonnegative(),
        recordCount24Hours: z.number().int().nonnegative(),
        assignedToolCount: z.number().int().nonnegative(),
        recordCount30Days: z.number().int().nonnegative(),
        noteCount7Days: z.number().int().nonnegative(),
        recentSharedNotes: z.array(z.strictObject({
          id: z.uuid(), patientId: z.uuid(), patientName: z.string(),
          type: z.enum(['TEXT','AUDIO']), sharedAt: z.iso.datetime(),
        })),
        patients: z.array(z.strictObject({id:z.uuid(),displayName:z.string(),lastRecordedAt:z.iso.datetime().nullable(),recordsThisWeek:z.number().int().nonnegative()})),
        daily: z.array(z.strictObject({date:z.iso.date(),recordCount:z.number().int().nonnegative(),meanIntensity:z.number().min(1).max(5).nullable()})),
        timeZone: z.string(),
        recent: z.array(z.strictObject({id:z.uuid(),patientId:z.uuid(),patientName:z.string(),emotionName:z.string(),emotionCode:z.string(),intensity:z.number().int().min(1).max(5),occurredAt:z.iso.datetime()})),
      }), ...errorResponses}},
  }, async (req, reply) => {
    const actor = identity(req);
    authorize('clinical.read', actor);
    authorize('session-items.read.shared', actor);
    await service().entitlements.requireAccess(actor);
    reply.header('Cache-Control', 'private, no-store');
    return service().dashboard.overview(actor);
  });
  app.get('/api/v1/psychologist/patients/:patientId/overview', {
    schema: {
      tags: ['Psychologist'],
      summary: 'Single currently linked patient, scoped to authenticated psychologist',
      params: z.strictObject({ patientId: z.uuid() }),
      response: {
        200: z.strictObject({
          id: z.uuid(), relationshipId: z.uuid(), displayName: z.string(), fullName: z.string().nullable(),
          startedAt: z.iso.datetime(), sharedNotesCount: z.number().int().nonnegative(),
        }),
        ...errorResponses,
      },
    },
  }, async req => {
    const actor = identity(req);
    authorize('clinical.read', actor);
    await service().entitlements.requireAccess(actor);
    const patient = await service().patientList.get(actor, req.params.patientId);
    if (!patient) throw new AppError('RESOURCE_NOT_FOUND', 404);
    return patient;
  });

const focusPatient = z.strictObject({
  patientId:z.uuid(),displayName:z.string(),previousDays:z.number().int().nonnegative(),currentDays:z.number().int().nonnegative(),lastRecordAt:z.iso.datetime().nullable(),
});
app.get('/api/v1/psychologist/home-focus', {
  schema:{tags:['Psychologist'],summary:'Plan-scoped, consent-safe operational focus and descriptive registration metrics',
    response:{200:z.strictObject({
      mode:z.enum(['BASIC','INSIGHTS','ADVANCED']),goalsAvailable:z.boolean(),
      coverage:z.strictObject({totalPatients:z.number().int().nonnegative(),eligiblePatients:z.number().int().nonnegative(),recentPatients:z.number().int().nonnegative()}),
      inactive:z.strictObject({count:z.number().int().nonnegative(),patients:z.array(focusPatient)}),
      frequency:z.strictObject({count:z.number().int().nonnegative(),patients:z.array(focusPatient)}),
      comparison:z.strictObject({eligiblePatients:z.number().int().nonnegative(),previousDays:z.number().int().nonnegative(),currentDays:z.number().int().nonnegative(),previousRate:z.number().min(0).max(100),currentRate:z.number().min(0).max(100)}).nullable(),
    }),...errorResponses}},
  }, async req=>{
    const actor=identity(req);
    await service().entitlements.requireAccess(actor);
    const ent=await service().entitlements.get(actor);
    const mode=ent.ADVANCED_ANALYTICS!==true?'BASIC':ent.ADVANCED_REPORTS===true?'ADVANCED':'INSIGHTS';
    return service().homeFocus.overview(actor,mode,ent.CARE_GOALS===true);
  });

const attentionReason = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('NEVER_RECORDED'), linkedDays: z.number().int().nonnegative() }),
  z.strictObject({ code: z.literal('INACTIVE'), daysSince: z.number().int().nonnegative(), lastRecordAt: z.iso.datetime() }),
  z.strictObject({ code: z.literal('EMOTION_RECURRENCE'), emotionCode: z.string(), emotionName: z.string(), distinctDays: z.number().int().positive(), windowDays: z.number().int().positive() }),
  z.strictObject({ code: z.literal('HIGH_INTENSITY'), emotionCode: z.string(), emotionName: z.string(), intensity: z.number().int().min(1).max(5), count: z.number().int().positive(), occurredAt: z.iso.datetime(), windowDays: z.number().int().positive() }),
]);
app.get('/api/v1/psychologist/attention', {
  schema:{tags:['Psychologist'],summary:'Deterministic, consent-scoped list of linked patients worth following up (no clinical interpretation)',
    response:{200:z.strictObject({
      total:z.number().int().nonnegative(),
      items:z.array(z.strictObject({patientId:z.uuid(),displayName:z.string(),reasons:z.array(attentionReason).min(1),referenceAt:z.iso.datetime().nullable()})).max(6),
    }),...errorResponses}},
  }, async (req, reply)=>{
    const actor=identity(req);
    authorize('clinical.read', actor);
    await service().entitlements.requireAccess(actor);
    reply.header('Cache-Control', 'private, no-store');
    return service().attention.overview(actor);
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
          id: z.uuid(), relationshipId: z.uuid(), displayName: z.string(), fullName: z.string().nullable(),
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
