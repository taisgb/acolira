import { z } from 'zod';

export const roleSchema = z.enum(['PATIENT','PSYCHOLOGIST','ADMIN']);
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(12).max(128);
const personNameSchema = z.string().trim().min(1).max(100);
export const TERMS_VERSION = '2026-12';
export const CRP_UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const;
export const pronounsSchema = z.enum(['SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY']);
/**
 * Cadastro novo: firstName + lastName + pronouns (displayName é derivado de nome e sobrenome).
 * Cadastro antigo: apenas displayName, aceito enquanto o app mobile não envia a identidade.
 */
export const registerSchema = z.strictObject({
  email: emailSchema, password: passwordSchema,
  role: z.enum(['PATIENT','PSYCHOLOGIST']),
  displayName: personNameSchema.optional(),
  firstName: personNameSchema.optional(),
  lastName: personNameSchema.optional(),
  pronouns: pronounsSchema.optional(),
  pronounsCustom: z.string().trim().min(1).max(60).optional(),
  crpNumber: z.string().trim().regex(/^[0-9]{3,8}$/).optional(),
  crpUf: z.enum(CRP_UFS).optional(),
  termsAccepted: z.literal(true).optional(),
}).superRefine((value, ctx) => {
  if ([value.firstName, value.lastName, value.pronouns].every(item => item === undefined)) {
    if (value.displayName === undefined) ctx.addIssue({ code: 'custom', path: ['firstName'], message: 'Informe nome e sobrenome' });
    if (value.pronounsCustom !== undefined) ctx.addIssue({ code: 'custom', path: ['pronounsCustom'], message: 'Pronome livre exige pronouns' });
    if (value.crpNumber !== undefined || value.crpUf !== undefined || value.termsAccepted !== undefined) ctx.addIssue({ code: 'custom', path: ['firstName'], message: 'CRP e aceite exigem nome, sobrenome e pronomes' });
    return;
  }
  if (value.termsAccepted !== true) ctx.addIssue({ code: 'custom', path: ['termsAccepted'], message: 'Aceite os Termos de Uso e a Política de Privacidade' });
  if (value.role === 'PSYCHOLOGIST') {
    if (value.crpNumber === undefined) ctx.addIssue({ code: 'custom', path: ['crpNumber'], message: 'Informe o número do CRP' });
    if (value.crpUf === undefined) ctx.addIssue({ code: 'custom', path: ['crpUf'], message: 'Informe a UF do CRP' });
  } else if (value.crpNumber !== undefined || value.crpUf !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['crpNumber'], message: 'CRP é só para profissionais' });
  }
  for (const [key, item] of [['firstName', value.firstName], ['lastName', value.lastName], ['pronouns', value.pronouns]] as const) {
    if (item === undefined) ctx.addIssue({ code: 'custom', path: [key], message: 'Campo obrigatório' });
  }
  if ((value.pronouns === 'OTHER') !== (value.pronounsCustom !== undefined)) {
    ctx.addIssue({ code: 'custom', path: ['pronounsCustom'], message: 'Informe o pronome só quando a opção for "Outro"' });
  }
}).transform(value => ({
  ...value,
  displayName: value.firstName !== undefined && value.lastName !== undefined ? `${value.firstName} ${value.lastName}`.slice(0, 100) : (value.displayName as string),
}));
export type Registration = z.infer<typeof registerSchema>;
export const loginSchema = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) });
export const refreshSchema = z.strictObject({ refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const tokensSchema = z.strictObject({ accessToken: z.string(), refreshToken: z.string(), tokenType: z.literal('Bearer'), expiresIn: z.number().int(), refreshExpiresAt: z.iso.datetime() });
export const userSchema = z.strictObject({ id: z.uuid(), email: z.email(), role: roleSchema, displayName: z.string(), emailVerified: z.boolean(), createdAt: z.iso.datetime(), timeZone: z.string().nullable(), timeZoneSource: z.enum(['DEVICE','MANUAL']).nullable() });
export const profileSchema = z.strictObject({ displayName: z.string().trim().min(1).max(100) });
export const sessionSchema = z.strictObject({ id: z.uuid(), createdAt: z.iso.datetime(), expiresAt: z.iso.datetime(), current: z.boolean() });
export const errorSchema = z.strictObject({ code: z.string(), requestId: z.string() });
export const errorResponses = { 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 429: errorSchema, 500: errorSchema, 503: errorSchema };
