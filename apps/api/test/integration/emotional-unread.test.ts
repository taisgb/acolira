import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices, type CareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { ProfessionalNotificationService } from '../../src/modules/notifications/service.js';
import type { EmailDelivery, EmailMessage } from '../../src/infrastructure/email/service.js';
import { createTestDatabase } from './helpers/database.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
class FakeMail implements EmailDelivery {
  messages: EmailMessage[]=[];
  async send(message: EmailMessage) { this.messages.push(message); }
  latest(to:string,kind:EmailMessage['kind']) {
    const entry=this.messages.filter(m=>m.to===to&&m.kind===kind).at(-1);
    if (!entry) throw new Error('Missing test mail'); return entry.token;
  }
}
const mail=new FakeMail();
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const config=loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
let db:Awaited<ReturnType<typeof createTestDatabase>>;
let auth:AuthService,care:CareServices,app:Awaited<ReturnType<typeof buildApp>>;
type Person={id:string;email:string;token:string;identity:{userId:string;role:'PATIENT'|'PSYCHOLOGIST'}};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);care=createCareServices(db.runtime,config,crypto,mail);});
beforeEach(async()=>{mail.messages=[];app=await buildApp(config,{auth,care,notifications:new ProfessionalNotificationService(db.runtime),checkDatabase:async()=>{}});});
afterEach(async()=>{await app?.close();});
afterAll(async()=>{await db?.close();});
async function person(role:'PATIENT'|'PSYCHOLOGIST'):Promise<Person> {
  const email=`${v7()}@example.com`,password=randomBytes(20).toString('hex');
  await auth.register({email,password,role,displayName:'Pessoa de teste'});
  const pair=await auth.login(email,password);
  const id=(await db.admin.query<{id:string}>('SELECT id FROM app.users WHERE email=$1',[email])).rows[0]!.id;
  const identity={userId:id,role};
  await care.verification.request(identity);await care.mail.deliverOne();
  await care.verification.confirm(identity,mail.latest(email,'verify-email'));
  return {id,email,token:pair.accessToken,identity};
}
function req(p:Person,method:'GET'|'POST'|'PATCH',url:string,payload?:object) {
  return app.inject({method,url,headers:{authorization:`Bearer ${p.token}`},...(payload?{payload}:{})});
}
async function link(p:Person,patient:Person) {
  const invite=await req(p,'POST','/api/v1/invitations',{email:patient.email});expect(invite.statusCode,invite.body).toBe(201);
  await care.mail.deliverOne();
  const result=await req(patient,'POST','/api/v1/invitations/accept',{token:mail.latest(patient.email,'invitation')});
  expect(result.statusCode,result.body).toBe(201);return result.json().id as string;
}
async function emotion(patient:Person) {
  const result=await req(patient,'POST','/api/v1/emotional-records',{
    emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,
    occurredAt:new Date().toISOString(),context:'PRIVATE-CONTEXT-NEVER-RETURN',contextTags:['WORK'],
  });expect(result.statusCode,result.body).toBe(201);return result.json().id as string;
}
const count=(p:Person)=>req(p,'GET','/api/v1/me/updates/unread-count');
const list=(p:Person)=>req(p,'GET','/api/v1/me/emotional-updates');
it('tracks only post-link emotions, excludes clinical text and permits idempotent reading',async()=>{
  const psychologist=await person('PSYCHOLOGIST'),patient=await person('PATIENT');
  await emotion(patient);await link(psychologist,patient);expect((await count(psychologist)).json()).toEqual({count:0});
  const recordId=await emotion(patient);expect((await count(psychologist)).json()).toEqual({count:1});
  const page=await list(psychologist);expect(page.statusCode).toBe(200);
  expect(page.headers['cache-control']).toContain('no-store');
  expect(page.body).not.toContain('PRIVATE-CONTEXT-NEVER-RETURN');
  expect(page.json().items).toHaveLength(1);
  expect(page.json().items[0]).toMatchObject({recordId,patientId:patient.id,readAt:null});
  const id=page.json().items[0].id as string;
  expect((await req(psychologist,'PATCH',`/api/v1/me/emotional-updates/${id}/read`)).statusCode).toBe(204);
  expect((await count(psychologist)).json()).toEqual({count:0});
  expect((await req(psychologist,'PATCH',`/api/v1/me/emotional-updates/${id}/read`)).statusCode).toBe(204);
});
it('prevents cross-account reading and removes revoked links immediately',async()=>{
  const a=await person('PSYCHOLOGIST'),b=await person('PSYCHOLOGIST'),patient=await person('PATIENT');
  const relationship=await link(a,patient);const recordId=await emotion(patient);
  const id=(await list(a)).json().items[0].id as string;
  expect((await count(a)).json()).toEqual({count:1});expect((await count(b)).json()).toEqual({count:0});
  expect((await list(b)).json().items).toEqual([]);
  expect((await req(b,'PATCH',`/api/v1/me/emotional-updates/${id}/read`)).statusCode).toBe(404);
  expect((await req(b,'PATCH',`/api/v1/me/emotional-records/${recordId}/read`)).statusCode).toBe(404);
  expect((await count(patient)).statusCode).toBe(403);
  await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=now() WHERE id=$1",[relationship]);
  expect((await count(a)).json()).toEqual({count:0});expect((await list(a)).json().items).toEqual([]);
  expect((await req(a,'PATCH',`/api/v1/me/emotional-updates/${id}/read`)).statusCode).toBe(404);
});
it('excludes logically deleted records from the unread count',async()=>{
  const psych=await person('PSYCHOLOGIST'),patient=await person('PATIENT');await link(psych,patient);
  const id=await emotion(patient);expect((await count(psych)).json()).toEqual({count:1});
  await db.admin.query('UPDATE app.emotional_records SET deleted_at=now() WHERE id=$1',[id]);
  expect((await count(psych)).json()).toEqual({count:0});expect((await list(psych)).json().items).toEqual([]);
});

it('counts one emotion, one note and one audio separately and revokes session access',async()=>{
 const professional=await person('PSYCHOLOGIST'),other=await person('PSYCHOLOGIST'),patient=await person('PATIENT');
 const relationship=await link(professional,patient);await emotion(patient);
 // guard_session_audio exige AUDIO_SESSION_ITEMS do profissional vinculado, avaliado sob a identidade do paciente (não como admin).
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '1 month' WHERE psychologist_id=$1",[professional.id]);
 await db.admin.query(`INSERT INTO app.session_items(id,patient_id,type,text_content_encrypted) VALUES($1,$2,'TEXT','{}'::jsonb)`,[v7(),patient.id]);
 await withIdentity(db.runtime,patient.identity,c=>c.query(`INSERT INTO app.session_items(id,patient_id,type,audio_storage_key,audio_duration_seconds,audio_size_bytes) VALUES($1,$2,'AUDIO',$3,1,100)`,[v7(),patient.id,`session-audio/${v7()}.m4a`]));
 expect((await count(professional)).json()).toEqual({count:3});
 const page=await req(professional,'GET','/api/v1/me/session-updates');expect(page.statusCode).toBe(200);expect(page.json().items).toHaveLength(2);
 const id=page.json().items[0].id;
 expect((await req(other,'PATCH',`/api/v1/me/session-updates/${id}/read`)).statusCode).toBe(404);
 expect((await req(professional,'PATCH',`/api/v1/me/session-updates/${id}/read`)).statusCode).toBe(204);
 expect((await count(professional)).json()).toEqual({count:2});
 expect((await req(professional,'PATCH',`/api/v1/me/session-updates/${id}/read`)).statusCode).toBe(204);
 expect((await count(professional)).json()).toEqual({count:2});
 await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=now() WHERE id=$1",[relationship]);
 expect((await count(professional)).json()).toEqual({count:0});
 expect((await req(professional,'GET','/api/v1/me/session-updates')).json().items).toEqual([]);
});
