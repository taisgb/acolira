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

export const feedbackViewSchema=z.strictObject({
 id:z.uuid(),
 userId:z.uuid(),
 userRole:feedbackRoleSchema,
 category:feedbackCategorySchema,
 message:z.string(),
 route:z.string().nullable(),
 clientVersion:z.string().nullable(),
 contactAllowed:z.boolean(),
 status:feedbackStatusSchema,
 createdAt:z.iso.datetime(),
 updatedAt:z.iso.datetime(),
});

export type FeedbackSubmission=z.infer<typeof feedbackSubmissionSchema>;
export type FeedbackStatus=z.infer<typeof feedbackStatusSchema>;
