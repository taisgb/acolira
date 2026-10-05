import { z } from 'zod';
const schema=z.object({
  BILLING_PROVIDER:z.enum(['disabled','mercadopago']).default('disabled'),
  BILLING_RECOVERY_WORKER_ENABLED:z.enum(['true','false']).default('true').transform(v=>v==='true'),
  BILLING_RECOVERY_POLL_MS:z.coerce.number().int().min(1000).max(60000).default(5000),
  MP_ACCESS_TOKEN:z.string().default(''),MP_WEBHOOK_SECRET:z.string().default(''),MP_COLLECTOR_ID:z.string().default(''),
  BILLING_RETURN_URL:z.string().default(''),
});
export function loadBillingConfig(env:NodeJS.ProcessEnv=process.env) {
  const parsed=schema.safeParse(env);if(!parsed.success)throw new Error('Invalid billing configuration');
  const config=parsed.data;
  if(config.BILLING_PROVIDER==='mercadopago') {
    if(!config.MP_ACCESS_TOKEN || config.MP_WEBHOOK_SECRET.length<32 || !/^\d+$/.test(config.MP_COLLECTOR_ID))throw new Error('Missing payment credentials');
    let url:URL;try{url=new URL(config.BILLING_RETURN_URL);}catch{throw new Error('Invalid billing return URL');}
    if(url.protocol!=='https:' || url.username || url.password || url.hash || url.search)throw new Error('HTTPS billing return URL required');
  }
  return config;
}
export type BillingConfig=ReturnType<typeof loadBillingConfig>;
