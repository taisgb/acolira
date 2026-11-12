import { z } from 'zod';

export const feedbackCategorySchema=z.enum(['BUG','CONFUSING','SUGGESTION','POSITIVE','OTHER']);
export const feedbackStatusSchema=z.enum(['NEW','REVIEWING','PLANNED','RESOLVED','REJECTED']);
export const feedbackRoleSchema=z.enum(['PATIENT','PSYCHOLOGIST']);

export const feedbackSubmissionSchema=z.strictObject({
 category:feedbackCategorySchema,
 message:z.string().trim().min(3).max(3000),
 // Path only. Query strings and fragments may contain invitation tokens or other secrets.
 route:z.string().trim().min(1).max(200).regex(/^\/(?!\/)[^?#]*$/).optional(),
 clientVersion:z.string().trim().min(1).max(50).regex(/^[A-Za-z0-9._+-]+$/).optional(),
 contactAllowed:z.boolean().default(false),
});

export const feedbackCreatedSchema=z.strictObject({
 id:z.uuid(),
 status:z.literal('NEW'),
 createdAt:z.iso.datetime(),
});

// Administrative listing: operational metadata only. Never the free text and never the author id.
export const feedbackSummarySchema=z.strictObject({
 id:z.uuid(),
 userRole:feedbackRoleSchema,
 category:feedbackCategorySchema,
 hasMessage:z.boolean(),
 route:z.string().nullable(),
 clientVersion:z.string().nullable(),
 contactAllowed:z.boolean(),
 status:feedbackStatusSchema,
 createdAt:z.iso.datetime(),
 updatedAt:z.iso.datetime(),
 // Retention (phase 1, simulation only): resolution date and the calculated date on which the free text WOULD be removed.
 resolvedAt:z.iso.datetime().nullable(),
 purgeDueAt:z.iso.datetime().nullable(),
});

// Retention simulation (phase 1). Read-only: no free text, no author id, nothing is ever removed by this endpoint.
// Phase 2 (actual deletion) is NOT implemented. Prerequisites: legal validation, backup retention (initial target
// 30 days) and a restore test. Target rule: text removed 90 days after RESOLVED/REJECTED, or 180 days after creation
// only for reports still NEW; REVIEWING/PLANNED never expire; metadata stays. Deadlines live in the database
// (care_private.product_feedback_retention_days), never here.
export const feedbackRetentionRuleSchema=z.enum(['RESOLVED_90D','NEW_180D','NOT_SUBJECT']);
const count=z.number().int().nonnegative();
export const feedbackRetentionSummarySchema=z.strictObject({
 referenceAt:z.iso.datetime(),
 resolvedDays:count,
 newDays:count,
 totalWithMessage:count,
 notSubject:count,
 wouldPurgeNow:count,
 wouldPurgeNowByRule:z.strictObject({RESOLVED_90D:count,NEW_180D:count}),
 dueNext30Days:count,
 dueNext30DaysByRule:z.strictObject({RESOLVED_90D:count,NEW_180D:count}),
});
export const feedbackRetentionItemSchema=z.strictObject({
 id:z.uuid(),
 status:feedbackStatusSchema,
 category:feedbackCategorySchema,
 rule:feedbackRetentionRuleSchema,
 purgeDueAt:z.iso.datetime().nullable(),
 wouldPurgeNow:z.boolean(),
});
export const feedbackRetentionSimulationSchema=z.strictObject({
 simulation:z.literal(true),
 summary:feedbackRetentionSummarySchema,
 items:z.array(feedbackRetentionItemSchema),
});

export const feedbackRevealReasonCodes=['AUTHOR_SUPPORT','BUG_INVESTIGATION','SECURITY_OR_ABUSE','DATA_SUBJECT_REQUEST','OTHER'] as const;
export const feedbackRevealReasonCodeSchema=z.enum(feedbackRevealReasonCodes);
// Predefined reason; the justification is optional except for OTHER (10-200 characters after trim when sent).
export const feedbackRevealRequestSchema=z.strictObject({
 reasonCode:feedbackRevealReasonCodeSchema,
 justification:z.string().trim().min(10).max(200).optional(),
}).refine(v=>v.reasonCode!=='OTHER'||v.justification!==undefined,{path:['justification'],message:'Justification is required for OTHER'});

// Exceptional, audited access to the free text (may contain clinical content).
export const feedbackRevealSchema=z.strictObject({
 id:z.uuid(),
 userId:z.uuid(),
 message:z.string(),
 revealedAt:z.iso.datetime(),
});

export type FeedbackRevealRequest=z.infer<typeof feedbackRevealRequestSchema>;
export type FeedbackSubmission=z.infer<typeof feedbackSubmissionSchema>;
export type FeedbackStatus=z.infer<typeof feedbackStatusSchema>;
