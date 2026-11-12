import { randomBytes } from 'node:crypto';
import { afterAll,afterEach,beforeAll,beforeEach,describe,expect,it } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices,type CareServices } from '../../src/modules/care/services.js';
import { GoalService } from '../../src/modules/goals/service.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import type { EmailDelivery,EmailMessage } from '../../src/infrastructure/email/service.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { createTestDatabase } from './helpers/database.js';
import type { Identity } from '../../src/security/authentication.js';

class TestMail implements EmailDelivery {
  messages:EmailMessage[]=[];
  async send(message:EmailMessage) {this.messages.push(message);}
  latest(email:string,kind:EmailMessage['kind']) {return this.messages.filter(m=>m.to===email && m.kind===kind).at(-1)!.token;}
}
const mail=new TestMail();
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const config=loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:CareServices,goals:GoalService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;identity:Identity;accessToken:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);care=createCareServices(db.runtime,config,crypto,mail);goals=new GoalService(db.runtime,crypto);});
beforeEach(async()=>{await db.admin.query('TRUNCATE care_private.mail_outbox');mail.messages=[];app=await buildApp(config,{auth,care,goals,checkDatabase:async()=>{}});});
afterEach(async()=>{await app?.close();});
afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<User> {
  const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');
  await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password);
  const id=(await db.admin.query('SELECT id FROM app.users WHERE email=$1',[email])).rows[0].id as string;
  const value={id,email,identity:{userId:id,role},accessToken:pair.accessToken};
  await care.verification.request(value.identity);await care.mail.deliverOne();await care.verification.confirm(value.identity,mail.latest(email,'verify-email'));
  return value;
}
const request=(who:User,method:'GET'|'POST',url:string,payload?:object)=>app.inject({method,url,headers:{authorization:`Bearer ${who.accessToken}`},...(payload?{payload}:{})});
async function link(psych:User,patient:User) {
  const r=await request(psych,'POST','/api/v1/invitations',{email:patient.email});expect(r.statusCode,r.body).toBe(201);await care.mail.deliverOne();
  const accepted=await request(patient,'POST','/api/v1/invitations/accept',{token:mail.latest(patient.email,'invitation')});
  expect(accepted.statusCode,accepted.body).toBe(201);return accepted.json().id as string;
}
const webp=()=>Buffer.concat([Buffer.from('RIFF'),Buffer.from([0x10,0,0,0]),Buffer.from('WEBP'),Buffer.alloc(16,1)]);
const setPhoto=(patient:User)=>withIdentity(db.runtime,patient.identity,c=>c.query('SELECT care_api.set_own_patient_photo($1)',[webp()]));
const readPhoto=(who:User,patientId:string)=>withIdentity(db.runtime,who.identity,async c=>(await c.query('SELECT image_bytes FROM care_api.read_patient_photo($1)',[patientId])).rowCount);
const visibleIds=(who:User)=>withIdentity(db.runtime,who.identity,async c=>(await c.query<{patient_id:string}>('SELECT patient_id FROM care_api.visible_patient_photo_ids()')).rows.map(r=>r.patient_id));
const setPlan=(psych:User,code:string)=>db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2) WHERE psychologist_id=$1",[psych.id,code]);
const expire=(psych:User)=>db.admin.query("UPDATE app.subscriptions SET trial_started_at=now()-interval '31 days',trial_ends_at=now()-interval '1 day' WHERE psychologist_id=$1",[psych.id]);
const regularize=(psych:User)=>db.admin.query("UPDATE app.subscriptions SET trial_ends_at=now()+interval '10 days' WHERE psychologist_id=$1",[psych.id]);
const has=(psych:User,feature:string)=>withIdentity(db.runtime,psych.identity,async c=>(await c.query<{ok:boolean}>('SELECT billing_api.has_feature($1,$2) AS ok',[psych.id,feature])).rows[0]!.ok);

describe.sequential('foto do paciente segue app.can_access_patient',()=>{
  it('psicóloga com vínculo ativo e acesso vigente lê; paciente lê a própria; outra psicóloga, admin e vínculo encerrado não leem',async()=>{
    const psych=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST'),patient=await user();
    const relationship=await link(psych,patient);await setPhoto(patient);
    expect(await readPhoto(psych,patient.id)).toBe(1);
    expect(await visibleIds(psych)).toEqual([patient.id]);
    expect(await readPhoto(patient,patient.id)).toBe(1);
    expect(await readPhoto(other,patient.id)).toBe(0);
    expect(await visibleIds(other)).toEqual([]);
    const admin:User={id:v7(),email:'x',accessToken:'',identity:{userId:v7(),role:'ADMIN'} as Identity};
    expect(await readPhoto(admin,patient.id)).toBe(0);
    expect(await visibleIds(admin)).toEqual([]);
    await care.relationships.end(patient.identity,relationship);
    expect(await readPhoto(psych,patient.id)).toBe(0);
    expect(await visibleIds(psych)).toEqual([]);
    expect(await readPhoto(patient,patient.id)).toBe(1);
  });
  it('assinatura expirada ou e-mail não verificado suspende a leitura; ao regularizar a foto volta sem recriar vínculo',async()=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user();
    const relationship=await link(psych,patient);await setPhoto(patient);
    expect(await readPhoto(psych,patient.id)).toBe(1);
    await expire(psych);
    expect(await readPhoto(psych,patient.id)).toBe(0);
    expect(await visibleIds(psych)).toEqual([]);
    expect(await readPhoto(patient,patient.id)).toBe(1);
    expect((await db.admin.query("SELECT status FROM app.psychologist_patient_relationships WHERE id=$1",[relationship])).rows[0].status).toBe('ACTIVE');
    await regularize(psych);
    expect(await readPhoto(psych,patient.id)).toBe(1);
    expect(await visibleIds(psych)).toEqual([patient.id]);
    await db.admin.query('UPDATE app.users SET email_verified_at=NULL WHERE id=$1',[psych.id]);
    expect(await readPhoto(psych,patient.id)).toBe(0);
    await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[psych.id]);
    expect(await readPhoto(psych,patient.id)).toBe(1);
  });
});

describe.sequential('panorama de metas exige CARE_GOALS e não ADVANCED_REPORTS',()=>{
  async function withGoal(plan:string){
    const psych=await user('PSYCHOLOGIST'),patient=await user();await link(psych,patient);await setPlan(psych,plan);
    const {id}=await goals.create(psych.identity,patient.id,{title:'Meta básica',measurement:'Minutos',unit:'minutos',baseline:0,target:15});
    await goals.status(patient.identity,id,{status:'ACTIVE',expectedVersion:1});
    return {psych,patient};
  }
  it('plano com CARE_GOALS e sem ADVANCED_REPORTS recebe o panorama; plano com ambos também',async()=>{
    const {psych,patient}=await withGoal('PROFESSIONAL');
    expect(await has(psych,'CARE_GOALS')).toBe(true);expect(await has(psych,'ADVANCED_REPORTS')).toBe(false);
    const overview=await care.careOverview.overview(psych.identity);
    expect(overview.goalsAvailable).toBe(true);
    expect(overview.totals.activeGoals).toBe(1);
    expect(overview.patients.find(p=>p.patientId===patient.id)).toMatchObject({activeGoals:1});
    await setPlan(psych,'ADVANCED');
    expect(await has(psych,'ADVANCED_REPORTS')).toBe(true);
    expect((await care.careOverview.overview(psych.identity)).totals.activeGoals).toBe(1);
  });
  it('plano sem CARE_GOALS recebe vazio e goalsAvailable=false',async()=>{
    const {psych}=await withGoal('PROFESSIONAL');
    const plan=(await db.admin.query("SELECT id FROM app.plans WHERE code='PROFESSIONAL'")).rows[0].id as string;
    await db.admin.query("UPDATE app.plan_features SET enabled=false WHERE plan_id=$1 AND feature='CARE_GOALS'",[plan]);
    try{
      expect(await has(psych,'CARE_GOALS')).toBe(false);
      const overview=await care.careOverview.overview(psych.identity);
      expect(overview.goalsAvailable).toBe(false);
      expect(overview.totals.activeGoals).toBe(0);
    }finally{await db.admin.query("UPDATE app.plan_features SET enabled=true WHERE plan_id=$1 AND feature='CARE_GOALS'",[plan]);}
  });
  it('mantém isolamento entre psicólogas',async()=>{
    const a=await withGoal('PROFESSIONAL'),b=await user('PSYCHOLOGIST');
    const overview=await care.careOverview.overview(b.identity);
    expect(overview.totals.activeGoals).toBe(0);expect(overview.patients).toEqual([]);
    expect((await care.careOverview.overview(a.psych.identity)).totals.activeGoals).toBe(1);
  });
});

describe.sequential('relatório PDF avançado com metas exige ADVANCED_REPORTS e CARE_GOALS',()=>{
  it('plano com ADVANCED_REPORTS sem CARE_GOALS gera o PDF sem falhar e sem metas',async()=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user();await link(psych,patient);await setPlan(psych,'ADVANCED');
    const {ReportService}=await import('../../src/modules/reports/service.js');
    const {AnalyticsRepository}=await import('../../src/modules/analytics/repository.js');
    const reports=new ReportService(new AnalyticsRepository(db.runtime),care.entitlements,goals);
    const plan=(await db.admin.query("SELECT id FROM app.plans WHERE code='ADVANCED'")).rows[0].id as string;
    const to=new Date().toISOString().slice(0,10),from=new Date(Date.now()-13*86400000).toISOString().slice(0,10);
    await db.admin.query("UPDATE app.plan_features SET enabled=false WHERE plan_id=$1 AND feature='CARE_GOALS'",[plan]);
    try{
      const pdf=await reports.export(psych.identity,patient.id,{from,to,mode:'FULL'});
      expect(Buffer.from(pdf as Uint8Array).subarray(0,4).toString()).toBe('%PDF');
    }finally{await db.admin.query("UPDATE app.plan_features SET enabled=true WHERE plan_id=$1 AND feature='CARE_GOALS'",[plan]);}
  });
});
