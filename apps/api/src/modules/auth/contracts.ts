import { z } from 'zod';

export const roleSchema = z.enum(['PATIENT','PSYCHOLOGIST','ADMIN']);
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(12).max(128);
export const registerSchema = z.strictObject({
  email: emailSchema, password: passwordSchema,
  role: z.enum(['PATIENT','PSYCHOLOGIST']), displayName: z.string().trim().min(1).max(100),
});
export type Registration = z.infer<typeof registerSchema>;
export const loginSchema = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) });
export const refreshSchema = z.strictObject({ refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const tokensSchema = z.strictObject({ accessToken: z.string(), refreshToken: z.string(), tokenType: z.literal('Bearer'), expiresIn: z.number().int(), refreshExpiresAt: z.iso.datetime() });
export const userSchema = z.strictObject({ id: z.uuid(), email: z.email(), role: roleSchema, displayName: z.string(), emailVerified: z.boolean(), createdAt: z.iso.datetime(), timeZone: z.string().nullable(), timeZoneSource: z.enum(['DEVICE','MANUAL']).nullable() });
export const profileSchema = z.strictObject({ displayName: z.string().trim().min(1).max(100) });
export const sessionSchema = z.strictObject({ id: z.uuid(), createdAt: z.iso.datetime(), expiresAt: z.iso.datetime(), current: z.boolean() });
export const errorSchema = z.strictObject({ code: z.string(), requestId: z.string() });
export const errorResponses = { 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 429: errorSchema, 500: errorSchema, 503: errorSchema };
