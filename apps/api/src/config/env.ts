import { z } from 'zod';

const isValidTimeZone = (value: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; } catch { return false; } };

const pgUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return ['postgres:', 'postgresql:'].includes(url.protocol) && !url.search;
}, 'Use PostgreSQL URL without connection query overrides');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  BFF_ORIGIN_SECRET: z.union([z.literal(''), z.string().min(32)]).default(''),
  LOG_LEVEL: z.enum(['silent', 'fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  DATABASE_URL: pgUrl,
  DATABASE_SSL: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  DATABASE_CA_FILE: z.string().default(''),
  CORS_ORIGINS: z.string().default('').transform(v => v.split(',').map(s => s.trim()).filter(Boolean)),
  PUBLIC_ROOT_DOMAIN: z.string().regex(/^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/).default('acolira.com.br'),
  TRIAL_DAYS: z.coerce.number().refine(v=>v===30,'Official trial is 30 days').default(30),
  ACTIVITY_TIME_ZONE: z.string().default('America/Sao_Paulo').refine(isValidTimeZone, 'Invalid IANA time zone'),
  TRIAL_PATIENT_LIMIT: z.coerce.number().refine(v=>v===4,'Official trial limit is 4').default(4),
}).superRefine((value, ctx) => {
  const deployed = ['production', 'staging'].includes(value.NODE_ENV);
  if (deployed && !value.DATABASE_SSL) ctx.addIssue({ code: 'custom', path: ['DATABASE_SSL'], message: 'TLS required' });
  if (deployed && !value.CORS_ORIGINS.length) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Explicit origins required' });
  if (deployed && value.PUBLIC_ROOT_DOMAIN === 'localhost') ctx.addIssue({ code: 'custom', path: ['PUBLIC_ROOT_DOMAIN'], message: 'Public root domain required outside local development' });
  for (const origin of value.CORS_ORIGINS) {
    try {
      const url = new URL(origin);
      if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) || (deployed && url.protocol !== 'https:')) throw new Error();
    } catch { ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Invalid origin' }); }
  }
});

export type Config = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration fields: ${[...new Set(result.error.issues.map(i => i.path.join('.')))].join(', ')}`);
  return result.data;
}
