import { z } from 'zod';

const schema = z.object({
  JWT_SECRET_BASE64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/).refine(v => Buffer.from(v,'base64').length === 32),
  JWT_ISSUER: z.string().min(1).default('acolira-api'),
  JWT_AUDIENCE: z.string().min(1).default('acolira-client'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(30),
});
export type AuthConfig = z.infer<typeof schema>;
export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid authentication configuration: ${parsed.error.issues.map(i => i.path.join('.')).join(', ')}`);
  return parsed.data;
}
