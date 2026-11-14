import { z } from 'zod';

// Contratos da area administrativa "Acesso e plano". Nenhum campo carrega dado clinico.
const id=z.uuid();
const date=z.iso.datetime({offset:true});
export const grantReasonCodes=['COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER'] as const;
export const grantReasonCodeSchema=z.enum(grantReasonCodes);
// 10-300 caracteres, sem e-mail, numero longo (telefone/documento) nem dado clinico; o banco revalida a regra.
export const justificationSchema=z.string().trim().min(10).max(300).refine(v=>!/\p{Cc}/u.test(v)&&!v.includes('@')&&!/\d{8,}/.test(v)&&!/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(v),'Justificativa nao pode conter e-mail, documento, telefone nem dado clinico');
export const maxGrantDays=90;

export const createPlanGrantBody=z.strictObject({
  planId:id,
  startsAt:z.iso.datetime({offset:true}).optional(),
  endsAt:z.iso.datetime({offset:true}).optional(),
  reasonCode:grantReasonCodeSchema,
  justification:justificationSchema,
}).refine(v=>!v.startsAt||!v.endsAt||new Date(v.endsAt)>new Date(v.startsAt),'endsAt must be after startsAt');
export const revokePlanGrantBody=z.strictObject({reasonCode:grantReasonCodeSchema,justification:justificationSchema});
export const setPatientLimitBody=z.strictObject({limit:z.number().int().min(1).max(1000),reasonCode:grantReasonCodeSchema,justification:justificationSchema});
export const clearPatientLimitBody=z.strictObject({reasonCode:grantReasonCodeSchema,justification:justificationSchema});

export const grantView=z.strictObject({
  id,planCode:z.string(),planName:z.string(),startsAt:date,endsAt:date,createdAt:date,createdBy:id,reasonCode:grantReasonCodeSchema,justification:z.string(),
  status:z.enum(['ACTIVE','SCHEDULED','EXPIRED','REVOKED']),revokedAt:date.nullable(),revokedBy:id.nullable(),revokeReasonCode:grantReasonCodeSchema.nullable(),revokeJustification:z.string().nullable(),
});
export const limitView=z.strictObject({
  id,limit:z.number().int(),createdAt:date,createdBy:id,reasonCode:grantReasonCodeSchema,justification:z.string(),active:z.boolean(),
  clearedAt:date.nullable(),clearedBy:id.nullable(),clearKind:z.enum(['REPLACED','REMOVED']).nullable(),clearReasonCode:grantReasonCodeSchema.nullable(),clearJustification:z.string().nullable(),
});
export const planAccessView=z.strictObject({
  psychologist:z.strictObject({id,displayName:z.string(),status:z.enum(['ACTIVE','BLOCKED']),emailVerified:z.boolean()}),
  // Assinatura comercial e pagamento real: somente leitura de app.subscriptions/billing_events (a concessao nunca os altera).
  subscription:z.strictObject({planCode:z.string(),planName:z.string(),planKind:z.enum(['TRIAL','PAID','GUEST','BETA']),status:z.string(),displayStatus:z.string(),currentPeriodStart:date.nullable(),currentPeriodEnd:date.nullable(),billingCycle:z.enum(['MONTHLY','ANNUAL']).nullable(),amountCents:z.number().int(),currency:z.literal('BRL'),validNow:z.boolean()}).nullable(),
  payment:z.strictObject({subscriptionStatus:z.string().nullable(),paidUntil:date.nullable(),pendingCheckout:z.boolean(),lastPayment:z.strictObject({status:z.enum(['APPROVED','REJECTED','REVERSED']),amountCents:z.number().int(),periodStart:date,periodEnd:date,receivedAt:date}).nullable()}),
  program:z.strictObject({kind:z.enum(['BETA','GUEST','NONE']),therapeuticLibraryBetaEnabled:z.boolean()}),
  trial:z.strictObject({startedAt:date.nullable(),endsAt:date.nullable(),active:z.boolean()}),
  currentGrant:grantView.nullable(),
  scheduledGrant:grantView.nullable(),
  patientLimit:z.strictObject({default:z.number().int().nullable(),individual:z.number().int().nullable(),effective:z.number().int().nullable(),activeRelationships:z.number().int().nonnegative()}),
  effective:z.strictObject({hasAccess:z.boolean(),features:z.array(z.string())}),
  history:z.strictObject({grants:z.array(grantView),patientLimits:z.array(limitView)}),
});
export const grantCreated=z.strictObject({id});
export const limitChanged=z.strictObject({effectiveLimit:z.number().int().nullable()});
export const myPermissions=z.strictObject({planGrants:z.boolean()});
export type PlanAccessView=z.infer<typeof planAccessView>;
