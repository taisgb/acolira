import { isIP } from 'node:net';
import { z } from 'zod';

const isValidTimeZone = (value: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; } catch { return false; } };

const pgUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return ['postgres:', 'postgresql:'].includes(url.protocol) && !url.search;
}, 'Use PostgreSQL URL without connection query overrides');

// Entradas aceitas: IP ou CIDR do proxy/ingress. Prefixo 0 (confia em qualquer origem) e valores como "true" sao recusados.
export function isValidProxyEntry(entry: string): boolean {
  const [address, prefix, ...rest] = entry.split('/');
  const version = isIP(address ?? '');
  if (!version || rest.length) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  const bits = Number(prefix);
  return bits >= 1 && bits <= (version === 4 ? 32 : 128);
}

const schema = z.object({
  // NODE_ENV segue a convencao do Node/Next.js: "production" em staging e producao.
  // A identidade do ambiente implantado vem de APP_ENV.
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  // Reutiliza o resultado da checagem de readiness por N ms (0 desliga). Padrao: 5000 em producao, 0 fora dela.
  READINESS_CACHE_MS: z.coerce.number().int().min(0).max(30000).optional(),
  TRUSTED_PROXY_CIDRS: z.string().default('').transform(v => v.split(',').map(s => s.trim()).filter(Boolean)),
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
  if (value.NODE_ENV === 'staging') ctx.addIssue({ code: 'custom', path: ['NODE_ENV'], message: 'Use NODE_ENV=production with APP_ENV=staging' });
  if (value.NODE_ENV === 'production' && value.APP_ENV !== 'staging' && value.APP_ENV !== 'production') ctx.addIssue({ code: 'custom', path: ['APP_ENV'], message: 'APP_ENV must be staging or production' });
  if (value.NODE_ENV !== 'production' && value.NODE_ENV !== 'staging' && (value.APP_ENV === 'staging' || value.APP_ENV === 'production')) ctx.addIssue({ code: 'custom', path: ['APP_ENV'], message: 'Deployed APP_ENV requires NODE_ENV=production' });
  if (deployed && !value.BFF_ORIGIN_SECRET) ctx.addIssue({ code: 'custom', path: ['BFF_ORIGIN_SECRET'], message: 'Required in deployed environments' });
  if (value.TRUSTED_PROXY_CIDRS.some(entry => !isValidProxyEntry(entry))) ctx.addIssue({ code: 'custom', path: ['TRUSTED_PROXY_CIDRS'], message: 'Use proxy IPs or CIDRs, never a catch-all range' });
  if (deployed && !value.DATABASE_SSL) ctx.addIssue({ code: 'custom', path: ['DATABASE_SSL'], message: 'TLS required' });
  if (deployed && !value.CORS_ORIGINS.length) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Explicit origins required' });
  if (deployed && value.PUBLIC_ROOT_DOMAIN === 'localhost') ctx.addIssue({ code: 'custom', path: ['PUBLIC_ROOT_DOMAIN'], message: 'Public root domain required outside local development' });
  for (const origin of value.CORS_ORIGINS) {
    try {
      const url = new URL(origin);
      if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) || (deployed && url.protocol !== 'https:')) throw new Error();
    } catch { ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Invalid origin' }); }
  }
}).transform(value => ({ ...value, APP_ENV: value.APP_ENV ?? value.NODE_ENV, READINESS_CACHE_MS: value.READINESS_CACHE_MS ?? (value.NODE_ENV === 'production' ? 5000 : 0) }));

export type Config = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration fields: ${[...new Set(result.error.issues.map(i => i.path.join('.')))].join(', ')}`);
  return result.data;
}
