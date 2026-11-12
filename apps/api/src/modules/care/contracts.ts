import { z } from 'zod';
import { ianaTimeZone } from '../users/time-zone.js';
import { emailSchema } from '../auth/contracts.js';
import {clientId,mutationFields} from '../../shared/sync.js';
export const idParams=z.strictObject({id:z.uuid()});
export const patientParams=z.strictObject({patientId:z.uuid()});
export const sharedRecordParams=z.strictObject({patientId:z.uuid(),id:z.uuid()});
export const pageQuery=z.strictObject({limit:z.coerce.number().int().min(1).max(100).default(30),offset:z.coerce.number().int().min(0).max(10000).default(0)});
export type Page=z.infer<typeof pageQuery>;
// Filtros opcionais do próprio paciente; aplicados antes da paginação.
export const ownRecordHistoryQuery=pageQuery.extend({
  from:z.iso.datetime({offset:true}).optional(),
  emotionId:z.uuid().optional(),
  contextTag:z.enum(['WORK','RELATIONSHIPS','FAMILY','HEALTH','SLEEP','STUDY','LEISURE','OTHER']).optional(),
  intensity:z.coerce.number().int().min(1).max(5).optional(),
});
// Filtros aplicados no banco, sempre após a validação do vínculo e das políticas RLS.
export const sharedRecordQuery=z.strictObject({...pageQuery.shape,from:z.iso.datetime({offset:true}).optional(),emotionId:z.uuid().optional()});
export type SharedRecordPage=z.infer<typeof sharedRecordQuery>;
export const tokenBody=z.strictObject({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)});
export const historyScope=z.enum(['NONE','LAST_30_DAYS','LAST_90_DAYS','ALL_HISTORY']);
export type HistoryScope=z.infer<typeof historyScope>;
export const contextTags=z.array(z.enum(['WORK','RELATIONSHIPS','FAMILY','HEALTH','SLEEP','STUDY','LEISURE','OTHER'])).max(4).refine(v=>new Set(v).size===v.length);
export const requiredContextTags=contextTags.min(1);
export const recordCreate=z.strictObject({clientGeneratedId:clientId.optional(),operationId:clientId.optional(),emotionId:z.uuid(),emotionVariantId:z.uuid().nullable().optional(),contextTags:requiredContextTags,contextAnalysisAllowed:z.literal(true).optional(),intensity:z.number().int().min(1).max(5),occurredAt:z.iso.datetime({offset:true}),context:z.string().max(4000).nullable().optional(),timeZone:ianaTimeZone.optional()});
export const recordUpdate=z.strictObject({...mutationFields,contextTags:requiredContextTags.optional(),contextAnalysisAllowed:z.literal(true).optional(),emotionId:z.uuid().optional(),emotionVariantId:z.uuid().nullable().optional(),intensity:z.number().int().min(1).max(5).optional(),context:z.string().max(4000).nullable().optional()}).refine(v=>Object.keys(v).some(k=>k!=='operationId'&&k!=='expectedVersion'));
export type RecordCreate=z.infer<typeof recordCreate>;
export type RecordUpdate=z.infer<typeof recordUpdate>;
export const recordView=z.strictObject({clientGeneratedId:z.uuid().nullable(),version:z.number().int(),id:z.uuid(),patientId:z.uuid(),emotionId:z.uuid(),emotionVariantId:z.uuid().nullable(),contextTags,contextAnalysisAllowed:z.boolean(),intensity:z.number().int(),occurredAt:z.iso.datetime(),context:z.string().nullable(),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime()});
export const relationshipView=z.strictObject({id:z.uuid(),psychologistId:z.uuid(),patientId:z.uuid(),status:z.enum(['PENDING','ACTIVE','ENDED','REVOKED']),startedAt:z.iso.datetime(),endedAt:z.iso.datetime().nullable(),historyAccessFrom:z.iso.datetime()});
export const consentView=z.strictObject({id:z.uuid(),relationshipId:z.uuid(),scope:historyScope,historyAccessFrom:z.iso.datetime(),createdAt:z.iso.datetime(),revokedAt:z.iso.datetime().nullable()});
// Optional as a pair for backwards compatibility with existing email-only clients.
// eslint-disable-next-line no-control-regex -- sanitização intencional de caracteres de controle
const invitationName=z.string().trim().min(1).max(100).regex(/^[^\u0000-\u001f\u007f]+$/);
export const invitationCreate=z.strictObject({email:emailSchema,firstName:invitationName.optional(),lastName:invitationName.optional()}).superRefine((value,ctx)=>{
  if((value.firstName!==undefined)!==(value.lastName!==undefined))ctx.addIssue({code:'custom',path:[value.firstName===undefined?'firstName':'lastName'],message:'Name and surname must be provided together'});
  if(value.firstName&&value.lastName&&`${value.firstName} ${value.lastName}`.length>100)ctx.addIssue({code:'custom',path:['lastName'],message:'Recipient name must be at most 100 characters'});
});
export type InvitationCreate=z.infer<typeof invitationCreate>;
export const invitationQuery=pageQuery.extend({search:z.string().trim().toLowerCase().max(254).default(''),status:z.enum(['ALL','PENDING','ACCEPTED','EXPIRED','CANCELED']).default('ALL'),sort:z.enum(['RECENT','OLDEST']).default('RECENT')});
export type InvitationQuery=z.infer<typeof invitationQuery>;
export const invitationView=z.strictObject({recipientName:z.string().nullable().describe('For an authorized active link: registered full name, invitation name, then account display name. Without an active link: invitation name only.'),updatedAt:z.iso.datetime(),patientId:z.uuid().nullable(),id:z.uuid(),email:z.email(),status:z.enum(['PENDING','ACCEPTED','EXPIRED','CANCELED']),expiresAt:z.iso.datetime(),createdAt:z.iso.datetime()});
export const emotionView=z.strictObject({id:z.uuid(),code:z.string(),name:z.string(),valence:z.enum(['POSITIVE','NEGATIVE']),displayOrder:z.number().int(),variants:z.array(z.strictObject({id:z.uuid(),code:z.string(),name:z.string(),displayOrder:z.number().int()}))});
export const historicalEmotionView=emotionView.extend({isActive:z.boolean(),variants:z.array(emotionView.shape.variants.element.extend({isActive:z.boolean()}))});
export const patientView=z.strictObject({id:z.uuid(),displayName:z.string(),relationshipId:z.uuid()});
export const accepted=z.strictObject({status:z.literal('accepted')});
export const createdId=z.strictObject({id:z.uuid()});

/** Versioned educational text, never patient records or diagnostic interpretation. */
export const psychoeducationResponse = z.strictObject({
  version: z.string().nullable(), enabled: z.boolean(), entries: z.array(z.strictObject({
    kind: z.enum(['MAIN_EMOTION','VARIANT']), emotionId: z.uuid(), variantId: z.uuid().nullable(), name: z.string(),
    shortDescription: z.string(), expandedDescription: z.string(), everydayExample: z.string(),
    reflectionPrompt: z.string(), differentiation: z.string(),
  })),
});
