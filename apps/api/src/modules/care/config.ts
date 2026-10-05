import { z } from 'zod';
const key=z.string().regex(/^[A-Za-z0-9+/]{43}=$/);
const arn=z.string().regex(/^arn:aws[a-z-]*:kms:[a-z0-9-]+:\d{12}:key\/[a-zA-Z0-9-]+$/);
const schema=z.object({
  CARE_MAIL_WORKER_ENABLED:z.enum(['true','false']).default('true').transform(v=>v==='true'),
  CRYPTO_PROVIDER:z.enum(['local','aws-kms']).default('local'),
  CRYPTO_KEY_ID:z.string().min(1).default('v1'),
  LOCAL_CRYPTO_KEYS_JSON:z.string().default('{}'),
  KMS_ALLOWED_KEY_IDS:z.string().default(''),AWS_REGION:z.string().default(''),
  SMTP_HOST:z.string().min(1).default('127.0.0.1'),SMTP_PORT:z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE:z.enum(['true','false']).default('false').transform(v=>v==='true'),
  SMTP_USER:z.string().default(''),SMTP_PASSWORD:z.string().default(''),
  SMTP_FROM:z.email().default('no-reply@acolira.local'),PUBLIC_APP_ORIGIN:z.url().default('http://localhost:5173'),
});
export function loadCareConfig(env:NodeJS.ProcessEnv=process.env) {
  const result=schema.safeParse(env);
  if(!result.success) throw new Error(`Invalid care configuration: ${result.error.issues.map(i=>i.path.join('.')).join(', ')}`);
  const config=result.data; const deployed=['staging','production'].includes(env.NODE_ENV??'');
  const origin=new URL(config.PUBLIC_APP_ORIGIN);
  if(origin.origin!==config.PUBLIC_APP_ORIGIN || !['http:','https:'].includes(origin.protocol)) throw new Error('Invalid application origin');
  let localKeys:Record<string,string>;
  try {localKeys=z.record(z.string(),key).parse(JSON.parse(config.LOCAL_CRYPTO_KEYS_JSON));} catch {throw new Error('Invalid local key configuration');}
  const allowedKeys=config.KMS_ALLOWED_KEY_IDS.split(',').map(v=>v.trim()).filter(Boolean);
  if(config.CRYPTO_PROVIDER==='local' && !localKeys[config.CRYPTO_KEY_ID]) throw new Error('Missing local encryption key');
  if(config.CRYPTO_PROVIDER==='aws-kms' && (!arn.safeParse(config.CRYPTO_KEY_ID).success || !allowedKeys.includes(config.CRYPTO_KEY_ID) || allowedKeys.some(k=>!arn.safeParse(k).success) || !config.AWS_REGION)) throw new Error('Invalid KMS configuration');
  if(deployed && (config.CRYPTO_PROVIDER!=='aws-kms' || origin.protocol!=='https:' || !config.SMTP_SECURE || !config.SMTP_USER || !config.SMTP_PASSWORD)) throw new Error('Production requires KMS, HTTPS and authenticated TLS SMTP');
  if(Object.values(localKeys).includes(env.JWT_SECRET_BASE64??'')) throw new Error('Signing and encryption keys must differ');
  return {...config,localKeys,allowedKeys,deployed};
}
export type CareConfig=ReturnType<typeof loadCareConfig>;
