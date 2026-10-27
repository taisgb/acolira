import { z } from 'zod';
const schema = z.object({
 ACOLIRA_PROFESSIONAL_PUSH_ENABLED:z.enum(['true','false']).default('false'),
 ACOLIRA_PUSH_ENABLED:z.enum(['true','false']).default('false'),
 EXPO_ACCESS_TOKEN:z.string().default(''),
}).superRefine((v,c)=>{if(v.ACOLIRA_PROFESSIONAL_PUSH_ENABLED==='true'&&v.ACOLIRA_PUSH_ENABLED!=='true')c.addIssue({code:'custom',path:['ACOLIRA_PROFESSIONAL_PUSH_ENABLED'],message:'Push delivery must be enabled'});if(v.ACOLIRA_PUSH_ENABLED==='true' && v.EXPO_ACCESS_TOKEN.trim().length<20)c.addIssue({code:'custom',path:['EXPO_ACCESS_TOKEN'],message:'Push access token required'});});
export function loadPushConfig(env:NodeJS.ProcessEnv=process.env){const v=schema.parse(env);return {professionalEnabled:v.ACOLIRA_PROFESSIONAL_PUSH_ENABLED==='true',enabled:v.ACOLIRA_PUSH_ENABLED==='true',accessToken:v.EXPO_ACCESS_TOKEN};}
