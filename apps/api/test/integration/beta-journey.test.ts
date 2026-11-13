import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import sharp from 'sharp';
import { afterAll,afterEach,beforeAll,beforeEach,describe,expect,it } from 'vitest';
import { createTestDatabase } from './helpers/database.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { totp } from '../../src/modules/admin/totp.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import { GoalService } from '../../src/modules/goals/service.js';
import { AnalyticsRepository } from '../../src/modules/analytics/repository.js';
import { AnalyticsService } from '../../src/modules/analytics/service.js';
import { ReportService } from '../../src/modules/reports/service.js';
import { ToolRepository } from '../../src/modules/tools/repository.js';
import { ToolService } from '../../src/modules/tools/service.js';
import { AccountService } from '../../src/modules/account/service.js';
import { BillingRepository } from '../../src/modules/billing/repository.js';
import { BillingService } from '../../src/modules/billing/service.js';
import { assertDatabaseSecurity } from '../../src/infrastructure/database/security.js';
import type { EmailMessage } from '../../src/infrastructure/email/service.js';

/**
 * Jornada completa do BETA contra a API real e o PostgreSQL real.
 * Estado compartilhado entre as etapas (describe.sequential): cada `it` depende das anteriores.
 */
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password=`Jornada-${randomBytes(12).toString('hex')}`;
const MANAUS='America/Manaus',SAO_PAULO='America/Sao_Paulo';
type Db=Awaited<ReturnType<typeof createTestDatabase>>;
let db:Db,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,app:Awaited<ReturnType<typeof buildApp>>;
let account:AccountService,billing:BillingService,analytics:AnalyticsService,reports:ReportService,goals:GoalService,sessionItems:SessionItemService,tools:ToolService;
const messages:EmailMessage[]=[];
const mailer={send:async(m:EmailMessage)=>{messages.push(m);}};
type Person={id:string;email:string;token:string};
const call=(method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE',url:string,who?:{token:string}|string,payload?:object)=>{
  const token=typeof who==='string'?who:who?.token;
  return app.inject({method,url:`/api/v1${url}`,headers:token?{authorization:`Bearer ${token}`}:{},...(payload?{payload}:{})});
};
/** Entrega o próximo e-mail do outbox e devolve a mensagem para o destinatário. */
async function deliver(to:string,kind:EmailMessage['kind']){
  expect(await care.mail.deliverOne()).toBe('DELIVERED');
  const message=messages.findLast(m=>m.to===to&&m.kind===kind);expect(message,`${kind} para ${to}`).toBeTruthy();return message!;
}
async function login(email:string):Promise<Person>{
  const r=await call('POST','/auth/login',undefined,{email,password});expect(r.statusCode,r.body).toBe(200);
  const token=r.json().accessToken as string;const me=await call('GET','/me',token);expect(me.statusCode,me.body).toBe(200);
  return {id:me.json().id as string,email,token};
}
/** Cria a conta pelo convite (rota pública) e devolve a pessoa autenticada. */
async function registerByInvitation(email:string,token:string,displayName:string):Promise<Person>{
  const r=await call('POST','/auth/register-invitation',undefined,{token,displayName,password});expect(r.statusCode,r.body).toBe(200);
  const me=await call('GET','/me',r.json().accessToken as string);expect(me.statusCode,me.body).toBe(200);
  return {id:me.json().id as string,email,token:r.json().accessToken as string};
}
let adminSession:{token:string,id:string};
async function adminLogin(){
  const a=await provisionAdmin(db.migrator,crypto,{mode:'create',email:`admin-${v7()}@example.test`,password,displayName:'Operação'});
  const secret=new URL(a.otpauthUri).searchParams.get('secret')!;
  const email=(await db.admin.query('SELECT email FROM app.users WHERE id=$1',[a.userId])).rows[0].email as string;
  const r=await call('POST','/admin/auth/login',undefined,{email,password,code:totp(secret,Math.floor(Date.now()/30000))});expect(r.statusCode,r.body).toBe(200);
  return {token:r.json().accessToken as string,id:a.userId};
}
/** Convida um paciente por e-mail (como psicóloga), abre o convite e cria a conta. */
async function enrollPatient(psych:Person,name:string,email=`${v7()}@example.test`){
  const created=await call('POST','/invitations',psych,{email});expect(created.statusCode,created.body).toBe(201);
  const token=(await deliver(email,'invitation')).token;
  const view=await call('POST','/invitations/resolve',undefined,{token});expect(view.json()).toMatchObject({state:'VALID',type:'PATIENT',email,hasAccount:false});
  const patient=await registerByInvitation(email,token,name);
  return {patient,invitationId:created.json().id as string};
}
const rel=async(psychId:string,patientId:string)=>(await db.admin.query('SELECT * FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND patient_id=$2',[psychId,patientId])).rows[0] as {id:string;status:string;started_at:Date;history_access_from:Date}|undefined;
const activeCount=async(psychId:string)=>(await db.admin.query("SELECT count(*)::int AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND status='ACTIVE'",[psychId])).rows[0].n as number;
const count=async(sql:string,args:unknown[])=>(await db.admin.query(sql,args)).rows[0].n as number;
/** Data local (YYYY-MM-DD) de um instante em um fuso. */
const localDate=(d:Date,zone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);

const state:{
  A?:Person;B?:Person;P1?:Person;P2?:Person;P3?:Person;P5?:Person;
  rel1?:string;emotionId?:string;midnightRecord?:string;nowRecord?:string;itemId?:string;goalId?:string;
  texts:{record:string;item:string;goal:string};betaInvitationId?:string;
}={texts:{record:`REGISTRO-SIGILOSO-${v7()}`,item:`ITEM-SIGILOSO-${v7()}`,goal:`META-SIGILOSA-${v7()}`}};

beforeAll(async()=>{
  db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);
  care=createCareServices(db.runtime,config,crypto,mailer);
  analytics=new AnalyticsService(new AnalyticsRepository(db.runtime),care.entitlements);goals=new GoalService(db.runtime,crypto);
  reports=new ReportService(new AnalyticsRepository(db.runtime),care.entitlements,goals);sessionItems=new SessionItemService(db.runtime,crypto,null);
  tools=new ToolService(new ToolRepository(db.runtime),crypto,care.entitlements);
  account=new AccountService(db.runtime,auth,crypto,mailer);
  billing=new BillingService(new BillingRepository(db.runtime),care.entitlements,null);
  await db.admin.query('TRUNCATE care_private.mail_outbox');
  state.emotionId=(await db.admin.query('SELECT id FROM app.emotions WHERE is_active LIMIT 1')).rows[0].id;
});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care,account,billing,analytics,reports,goals,sessionItems,tools,checkDatabase:()=>assertDatabaseSecurity(db.runtime)});});
afterEach(async()=>{await app?.close();});
afterAll(async()=>{if(db){await db.admin.query('TRUNCATE care_private.mail_outbox');await db.admin.query("DELETE FROM app.invitations WHERE invitation_type='BETA'");await db.close();}});

describe.sequential('jornada completa do beta',()=>{
  it('1. ADMIN com MFA convida a psicóloga A: convite pendente e e-mail no outbox sem segredo em claro',async()=>{
    adminSession=await adminLogin();
    // Sem MFA/papel o convite beta é negado.
    const outsider=await call('POST','/admin/beta/invitations',await (async()=>{const e=`${v7()}@example.test`;await auth.register({email:e,password,role:'PATIENT',displayName:'Comum'});return (await auth.login(e,password)).accessToken;})(),{email:`${v7()}@example.test`});
    expect(outsider.statusCode).toBe(403);
    const email=`psicologa-a-${v7()}@example.test`;
    const r=await call('POST','/admin/beta/invitations',adminSession,{email});expect(r.statusCode,r.body).toBe(201);
    state.betaInvitationId=r.json().id;
    const row=(await db.admin.query('SELECT invitation_type,status,email,token_hash FROM app.invitations WHERE id=$1',[state.betaInvitationId])).rows[0];
    expect(row).toMatchObject({invitation_type:'BETA',status:'PENDING',email});
    const message=await deliver(email,'invitation');
    // O token em claro existe apenas na mensagem entregue: o banco guarda somente o hash.
    expect(JSON.stringify(row)).not.toContain(message.token);expect(row.token_hash).not.toBe(message.token);
    const outbox=await db.admin.query('SELECT * FROM care_private.mail_outbox');expect(JSON.stringify(outbox.rows)).not.toContain(message.token);
    (state as Record<string,unknown>).betaToken=message.token;(state as Record<string,unknown>).emailA=email;
  });

  it('2. A abre o convite, cria a conta, entra: papel PSYCHOLOGIST, assinatura BETA, preço zero, limite 4 e capacidades do Avançado',async()=>{
    const token=(state as Record<string,unknown>).betaToken as string,email=(state as Record<string,unknown>).emailA as string;
    expect((await call('POST','/invitations/resolve',undefined,{token})).json()).toMatchObject({state:'VALID',type:'BETA',email,hasAccount:false});
    // Identidade e plano nunca vêm do cliente.
    for(const extra of [{role:'ADMIN'},{plan:'ADVANCED'},{email:'x@example.test'}])expect((await call('POST','/auth/register-invitation',undefined,{token,displayName:'Ana Beta',password,...extra})).statusCode).toBe(400);
    const created=await registerByInvitation(email,token,'Ana Beta');
    const A=await login(email);expect(A.id).toBe(created.id);state.A=A;
    const me=(await call('GET','/me',A)).json();expect(me).toMatchObject({role:'PSYCHOLOGIST',emailVerified:true});
    expect((await call('POST','/invitations/resolve',undefined,{token})).json()).toEqual({state:'ACCEPTED'});
    expect((await db.admin.query('SELECT status,amount,billing_cycle FROM app.subscriptions WHERE psychologist_id=$1',[A.id])).rows[0]).toEqual({status:'BETA',amount:0,billing_cycle:null});
    const own=await call('GET','/subscriptions/me',A);expect(own.statusCode,own.body).toBe(200);
    const ent=(await call('GET','/subscriptions/me/entitlements',A)).json() as Record<string,unknown>;
    expect(ent.PATIENT_LIMIT).toBe(4);
    // Capacidades equivalentes ao plano Avançado (paridade já exigida por admin.test.ts em plan_features).
    const advanced=await db.admin.query("SELECT feature,enabled FROM app.plan_features f JOIN app.plans p ON p.id=f.plan_id WHERE p.code='ADVANCED'");
    const compared=advanced.rows.filter(f=>f.feature in ent);expect(compared.length).toBeGreaterThan(5);
    for(const f of compared)expect(ent[f.feature],f.feature).toBe(f.enabled);
    expect((await db.admin.query("SELECT p.code FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=$1",[A.id])).rows[0].code).toBe('BETA');
  });

  it('3. A configura o espaço profissional e o próprio fuso',async()=>{
    const A=state.A!;
    const space=await call('PUT','/me/professional-space',A,{spaceName:'Espaço Ana',welcomeMessage:null,accentTheme:'SAGE',active:true,publicBio:null,guidance:null,registration:null,showCrp:false,showBio:false,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null});
    expect(space.statusCode,space.body).toBe(200);expect(space.json()).toMatchObject({spaceName:'Espaço Ana',accentTheme:'SAGE',active:true});
    expect((await call('GET','/me/professional-space',A)).json()).toMatchObject({spaceName:'Espaço Ana',active:true});
    const tz=await call('PUT','/me/time-zone',A,{timeZone:SAO_PAULO,source:'MANUAL'});expect(tz.statusCode,tz.body).toBe(200);expect(tz.json()).toEqual({timeZone:SAO_PAULO,source:'MANUAL'});
    expect((await call('GET','/me',A)).json()).toMatchObject({timeZone:SAO_PAULO,timeZoneSource:'MANUAL'});
  });

  it('4. A acessa os recursos do plano sem pacientes: estados vazios coerentes, sem erro 500',async()=>{
    const A=state.A!;
    const dash=await call('GET','/psychologist/dashboard',A);expect(dash.statusCode,dash.body).toBe(200);
    expect(dash.json()).toMatchObject({patientCount:0,recordCount24Hours:0,recordCount30Days:0,patients:[],recentSharedNotes:[]});
    expect((await call('GET','/psychologist/patients',A)).json()).toEqual([]);
    const overview=await call('GET','/psychologist/patients/overview',A);expect(overview.statusCode,overview.body).toBe(200);expect(overview.json()).toMatchObject({total:0,patients:[]});
    const focus=await call('GET','/psychologist/home-focus',A);expect(focus.statusCode,focus.body).toBe(200);expect(focus.json()).toMatchObject({mode:'ADVANCED',coverage:{totalPatients:0}});
    {const r=await call('GET','/therapeutic-tools',A);expect(r.statusCode,r.body).toBe(200);}
    expect((await call('GET','/invitations',A)).statusCode).toBe(200);
    // Análises exigem paciente vinculado: um id inexistente nega sem vazar existência nem 500.
    for(const kind of ['overview','summary','advanced']){const r=await call('GET',`/psychologist/patients/${v7()}/analytics/${kind}?days=7`,A);expect([403,404],`${kind} ${r.body}`).toContain(r.statusCode);}
    const pdf=await call('GET',`/psychologist/patients/${v7()}/reports.pdf?days=7`,A);expect([403,404],pdf.body).toContain(pdf.statusCode);
  });

  it('5. A convida P1; P1 cria a conta pelo convite, o vínculo fica ACTIVE e o consentimento segue a escolha',async()=>{
    const A=state.A!;
    const {patient,invitationId}=await enrollPatient(A,'Paula Um');state.P1=patient;
    const link=await rel(A.id,patient.id);expect(link).toMatchObject({status:'ACTIVE'});state.rel1=link!.id;
    // Opção padrão: sem histórico anterior ao vínculo.
    expect(link!.history_access_from).toEqual(link!.started_at);
    const pending=(await call('GET','/invitations?status=ACCEPTED',A)).json() as {id:string;status:string}[];expect(pending.find(i=>i.id===invitationId)).toMatchObject({status:'ACCEPTED'});
    expect(await care.entitlements.get({userId:A.id,role:'PSYCHOLOGIST'})).toMatchObject({PATIENT_LIMIT:4});
    expect((await call('GET','/psychologist/patients',A)).json()).toEqual([expect.objectContaining({id:patient.id,relationshipId:link!.id})]);
    // Alternativa: o paciente libera todo o histórico.
    const consent=await call('PUT',`/relationships/${link!.id}/history-consent`,patient,{scope:'ALL_HISTORY'});expect(consent.statusCode,consent.body).toBe(200);
    const after=await rel(A.id,patient.id);expect(after!.history_access_from.getTime()).toBeLessThan(after!.started_at.getTime());
    expect((await call('GET','/consents',patient)).json()).toEqual([expect.objectContaining({relationshipId:link!.id,scope:'ALL_HISTORY',revokedAt:null})]);
    // A psicóloga não define o consentimento do paciente.
    expect((await call('PUT',`/relationships/${link!.id}/history-consent`,A,{scope:'NONE'})).statusCode).toBeGreaterThanOrEqual(400);
  });

  it('6. P1 define o fuso, registra emoções (inclusive perto da meia-noite local), item de sessão e check-in de meta',async()=>{
    const A=state.A!,P1=state.P1!;
    const tz=await call('PUT','/me/time-zone',P1,{timeZone:MANAUS,source:'DEVICE'});expect(tz.statusCode,tz.body).toBe(200);expect(tz.json()).toEqual({timeZone:MANAUS,source:'DEVICE'});
    // 23:50 em Manaus há dois dias = 03:50Z do dia seguinte: a data local é a do dia anterior ao UTC.
    const base=new Date();base.setUTCDate(base.getUTCDate()-2);
    const localDay=localDate(new Date(base.getTime()-4*3600e3),MANAUS);
    const midnight=new Date(`${localDay}T23:50:00-04:00`);
    expect(localDate(midnight,MANAUS)).toBe(localDay);expect(midnight.toISOString().slice(0,10)).not.toBe(localDay);
    const emotionId=state.emotionId!;
    const m=await call('POST','/emotional-records',P1,{emotionId,intensity:4,occurredAt:midnight.toISOString(),timeZone:MANAUS,context:state.texts.record,contextTags:['WORK']});
    expect(m.statusCode,m.body).toBe(201);state.midnightRecord=m.json().id;
    expect((await db.admin.query('SELECT local_date::text AS d,time_zone FROM app.emotional_records WHERE id=$1',[m.json().id])).rows[0]).toEqual({d:localDay,time_zone:MANAUS});
    (state as Record<string,unknown>).midnightLocalDay=localDay;
    const n=await call('POST','/emotional-records',P1,{emotionId,intensity:2,occurredAt:new Date(Date.now()-60000).toISOString(),context:`agora ${state.texts.record}`,contextTags:['FAMILY']});
    expect(n.statusCode,n.body).toBe(201);state.nowRecord=n.json().id;
    expect((await call('GET','/emotional-records',P1)).json()).toHaveLength(2);
    expect((await call('GET','/tools/self-guided',P1)).statusCode).toBe(200);
    const image=await sharp({create:{width:16,height:16,channels:3,background:'#789'}}).png().toBuffer();
    const photo=await app.inject({method:'POST',url:'/api/v1/me/patient-photo',headers:{authorization:`Bearer ${P1.token}`,'content-type':'application/octet-stream'},payload:image});expect(photo.statusCode,photo.body).toBeLessThan(300);
    // Item "para falar na próxima sessão" (texto).
    const item=await call('POST','/session-items',P1,{content:state.texts.item});expect(item.statusCode,item.body).toBe(201);state.itemId=item.json().id;
    // Meta criada por A; o paciente aceita e faz check-in.
    const goal=await call('POST',`/psychologist/patients/${P1.id}/goals`,A,{title:'Caminhada leve',measurement:state.texts.goal,unit:'',baseline:null,target:null,trackingType:'FREQUENCY',frequencyTarget:3});
    expect(goal.statusCode,goal.body).toBe(201);state.goalId=goal.json().id;
    const listed=(await call('GET','/care-goals',P1)).json() as {id:string;version:number}[];const mine=listed.find(g=>g.id===state.goalId)!;expect(mine).toBeTruthy();
    expect((await call('PATCH',`/care-goals/${state.goalId}`,P1,{status:'ACTIVE',expectedVersion:mine.version})).statusCode).toBe(204);
    const checkin=await call('POST',`/care-goals/${state.goalId}/check-ins`,P1,{date:localDate(new Date(),MANAUS),timeZone:MANAUS,outcome:'DONE'});expect(checkin.statusCode,checkin.body).toBe(201);
    const seen=(await call('GET',`/psychologist/patients/${P1.id}/goals`,A)).json() as {id:string}[];expect(seen.map(g=>g.id)).toContain(state.goalId);
  });

  it('7. A vê P1: lista, histórico, itens de sessão, análises no dia local de P1, Home, dashboard e PDF',async()=>{
    const A=state.A!,P1=state.P1!;
    expect((await call('GET','/psychologist/patients',A)).json().map((p:{id:string})=>p.id)).toContain(P1.id);
    const records=await call('GET',`/psychologist/patients/${P1.id}/emotional-records`,A);expect(records.statusCode,records.body).toBe(200);
    expect((records.json() as {id:string}[]).map(r=>r.id).sort()).toEqual([state.midnightRecord,state.nowRecord].sort());
    expect((await call('GET',`/psychologist/patients/${P1.id}/emotional-records/${state.midnightRecord}`,A)).statusCode).toBe(200);
    expect((await call('GET',`/psychologist/patients/${P1.id}/photo`,A)).statusCode).toBe(200);
    const items=await call('GET',`/psychologist/patients/${P1.id}/session-items`,A);expect(items.statusCode,items.body).toBe(200);
    expect(JSON.stringify(items.json())).toContain(state.texts.item);
    for(const kind of ['overview','summary','advanced']){
      const r=await call('GET',`/psychologist/patients/${P1.id}/analytics/${kind}?days=7`,A);expect(r.statusCode,`${kind} ${r.body}`).toBe(200);
    }
    const summary=(await call('GET',`/psychologist/patients/${P1.id}/analytics/summary?days=7`,A)).json();
    // O registro de 23:50 em Manaus pertence ao dia local de P1 (e não ao dia UTC seguinte).
    const daily=summary.daily as {date:string;recordCount:number}[];
    expect(daily.find(d=>d.date===(state as Record<string,unknown>).midnightLocalDay)).toMatchObject({recordCount:1});
    expect(daily.reduce((n,d)=>n+d.recordCount,0)).toBe(2);
    const overview=await call('GET','/psychologist/patients/overview',A);expect(overview.statusCode,overview.body).toBe(200);expect(overview.json()).toMatchObject({total:1});
    const focus=await call('GET','/psychologist/home-focus',A);expect(focus.statusCode,focus.body).toBe(200);expect(focus.json()).toMatchObject({coverage:{totalPatients:1}});
    const dash=await call('GET','/psychologist/dashboard',A);expect(dash.statusCode,dash.body).toBe(200);
    expect(dash.json()).toMatchObject({patientCount:1,recordCount30Days:2});expect(dash.json().patients.map((p:{id:string})=>p.id)).toEqual([P1.id]);
    expect((await call('GET',`/psychologist/patients/${P1.id}/overview`,A)).statusCode).toBe(200);
    const pdf=await call('GET',`/psychologist/patients/${P1.id}/reports.pdf?days=7`,A);expect(pdf.statusCode,pdf.body.slice(0,200)).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');expect(pdf.rawPayload.subarray(0,4).toString()).toBe('%PDF');
  });

  it('8. Limite do plano: quatro pacientes ativos; o quinto é recusado sem conta nem vínculo parcial',async()=>{
    const A=state.A!;
    const extra:Person[]=[state.P1!];
    for(const name of ['Paulo Dois','Paola Três','Pedro Quatro']){extra.push((await enrollPatient(A,name)).patient);}
    expect(await activeCount(A.id)).toBe(4);
    state.P3=extra[2]!;
    const email=`quinto-${v7()}@example.test`;const created=await call('POST','/invitations',A,{email});
    const accounts=await count('SELECT count(*)::int AS n FROM app.users',[]);const links=await count('SELECT count(*)::int AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1',[A.id]);
    if(created.statusCode===201){
      const token=(await deliver(email,'invitation')).token;
      const refused=await call('POST','/auth/register-invitation',undefined,{token,displayName:'Quinto',password});
      expect(refused.statusCode).toBeGreaterThanOrEqual(400);expect(refused.json().code).toBe('PATIENT_LIMIT_REACHED');
      expect((await call('POST','/invitations/resolve',undefined,{token})).json().state).toBe('VALID');
    }else{expect(created.json().code).toBe('PATIENT_LIMIT_REACHED');}
    expect(await count('SELECT count(*)::int AS n FROM app.users',[])).toBe(accounts);
    expect((await db.admin.query('SELECT 1 FROM app.users WHERE email=$1',[email])).rowCount).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1',[A.id])).toBe(links);
    expect(await activeCount(A.id)).toBe(4);
  });

  it('9. Isolamento: B, P2 (só de B), paciente sem vínculo e ADMIN não alcançam dados clínicos de A',async()=>{
    const A=state.A!,P1=state.P1!;
    const emailB=`psicologa-b-${v7()}@example.test`;
    expect((await call('POST','/admin/beta/invitations',adminSession,{email:emailB})).statusCode).toBe(201);
    const tokenB=(await deliver(emailB,'invitation')).token;await registerByInvitation(emailB,tokenB,'Beatriz Beta');
    const B=await login(emailB);state.B=B;
    expect((await db.admin.query("SELECT status FROM app.subscriptions WHERE psychologist_id=$1",[B.id])).rows[0].status).toBe('BETA');
    const {patient:P2}=await enrollPatient(B,'Pietra Dois-de-B');state.P2=P2;
    // Paciente sem vínculo algum.
    const solo={email:`solo-${v7()}@example.test`};await auth.register({email:solo.email,password,role:'PATIENT',displayName:'Sem Vínculo'});
    const soloPerson=await login(solo.email);
    await call('POST','/emotional-records',soloPerson,{emotionId:state.emotionId!,intensity:3,occurredAt:new Date(Date.now()-60000).toISOString(),context:'registro do sem vínculo',contextTags:['WORK']});
    // B não vê nada de A / P1.
    expect((await call('GET','/psychologist/patients',B)).json().map((p:{id:string})=>p.id)).toEqual([P2.id]);
    const denied=async(url:string,method:'GET'|'POST'='GET',who:Person=B)=>{const r=await call(method,url,who);expect([403,404],`${method} ${url} -> ${r.statusCode} ${r.body.slice(0,120)}`).toContain(r.statusCode);expect(r.body).not.toContain(state.texts.record);expect(r.body).not.toContain(state.texts.item);expect(r.body).not.toContain(state.texts.goal);};
    await denied(`/psychologist/patients/${P1.id}/emotional-records`);
    await denied(`/psychologist/patients/${P1.id}/emotional-records/${state.midnightRecord}`);
    await denied(`/psychologist/patients/${P1.id}/session-items`);
    await denied(`/psychologist/patients/${P1.id}/goals`);
    await denied(`/psychologist/patients/${P1.id}/overview`);
    await denied(`/psychologist/patients/${P1.id}/photo`);
    await denied(`/psychologist/patients/${P1.id}/tool-assignments`);
    await denied(`/psychologist/patients/${P1.id}/tool-artifacts`);
    await denied(`/psychologist/patients/${P1.id}/reports.pdf?days=7`);
    for(const kind of ['overview','summary','advanced'])await denied(`/psychologist/patients/${P1.id}/analytics/${kind}?days=7`);
    await denied(`/session-items/${state.itemId}`);await denied(`/emotional-records/${state.midnightRecord}`);
    await denied(`/relationships/${state.rel1}`);
    const bGoals=await call('POST',`/psychologist/patients/${P1.id}/goals`,B,{title:'Invasão',measurement:'tentativa indevida',unit:'',baseline:null,target:null,trackingType:'ACTION'});expect([403,404]).toContain(bGoals.statusCode);
    expect(await count("SELECT count(*)::int AS n FROM app.care_goals WHERE patient_id=$1",[P1.id])).toBe(1);
    const bDash=(await call('GET','/psychologist/dashboard',B)).json();expect(bDash).toMatchObject({patientCount:1});expect(JSON.stringify(bDash)).not.toContain(P1.id);
    // A não vê P2 nem o paciente sem vínculo.
    const aList=(await call('GET','/psychologist/patients',A)).json().map((p:{id:string})=>p.id);expect(aList).not.toContain(P2.id);expect(aList).not.toContain(soloPerson.id);expect(aList).toHaveLength(4);
    for(const other of [P2,soloPerson]){await denied(`/psychologist/patients/${other.id}/emotional-records`,'GET',A);await denied(`/psychologist/patients/${other.id}/analytics/summary?days=7`,'GET',A);await denied(`/psychologist/patients/${other.id}/reports.pdf?days=7`,'GET',A);await denied(`/psychologist/patients/${other.id}/session-items`,'GET',A);}
    // Paciente sem vínculo e P2 não enxergam P1 nem itens de A.
    expect((await call('GET','/session-items',soloPerson)).json()).toEqual([]);
    // ADMIN: só projeções operacionais, sem conteúdo clínico.
    for(const resource of ['overview','users','relationships','invitations','subscriptions','audit']){
      const r=await call('GET',`/admin/${resource}`,adminSession);expect(r.statusCode,`${resource} ${r.body.slice(0,200)}`).toBe(200);
      for(const secret of [state.texts.record,state.texts.item,state.texts.goal,'token_hash'])expect(r.body,resource).not.toContain(secret);
    }
    await denied(`/session-items/${state.itemId}`,'GET',adminSession as unknown as Person);
    await denied(`/psychologist/patients/${P1.id}/emotional-records`,'GET',adminSession as unknown as Person);
    await denied(`/psychologist/patients/${P1.id}/reports.pdf?days=7`,'GET',adminSession as unknown as Person);
  });

  it('10. Encerrar o vínculo remove o acesso de A aos dados de P1 e libera uma vaga',async()=>{
    const A=state.A!,P1=state.P1!;
    expect(await activeCount(A.id)).toBe(4);
    const ended=await call('POST',`/relationships/${state.rel1}/end`,A);expect(ended.statusCode,ended.body).toBe(204);
    expect((await rel(A.id,P1.id))!.status).not.toBe('ACTIVE');
    expect(await activeCount(A.id)).toBe(3);
    expect((await call('GET','/psychologist/patients',A)).json().map((p:{id:string})=>p.id)).not.toContain(P1.id);
    for(const url of [`/psychologist/patients/${P1.id}/emotional-records`,`/psychologist/patients/${P1.id}/session-items`,`/psychologist/patients/${P1.id}/goals`,`/psychologist/patients/${P1.id}/analytics/summary?days=7`,`/psychologist/patients/${P1.id}/reports.pdf?days=7`,`/psychologist/patients/${P1.id}/overview`,`/psychologist/patients/${P1.id}/photo`]){
      const r=await call('GET',url,A);expect([403,404],`${url} ${r.statusCode}`).toContain(r.statusCode);expect(r.body).not.toContain(state.texts.record);
    }
    expect(JSON.stringify((await call('GET','/psychologist/dashboard',A)).json())).not.toContain(P1.id);
    // Os dados continuam do paciente: nada foi apagado.
    expect((await call('GET','/emotional-records',P1)).json()).toHaveLength(2);expect((await call('GET','/session-items',P1)).json()).toHaveLength(1);
    // A vaga liberada pode ser usada por um novo convite.
    const again=await enrollPatient(A,'Substituta');expect(await activeCount(A.id)).toBe(4);state.P5=again.patient;
  });

  it('11. Encerrar o BETA migra A para Trial sem apagar dados',async()=>{
    const A=state.A!,B=state.B!;
    const tables=['emotional_records','session_items','care_goals','psychologist_patient_relationships','invitations'];
    const snapshot=async()=>Object.fromEntries(await Promise.all(tables.map(async t=>[t,(await db.admin.query(`SELECT count(*)::int AS n FROM app.${t}`)).rows[0].n as number])));
    const before=await snapshot();
    const ended=await call('PUT',`/admin/subscriptions/${A.id}/beta`,adminSession,{enabled:false});expect(ended.statusCode,ended.body).toBe(204);
    const sub=(await db.admin.query('SELECT status,trial_started_at,trial_ends_at FROM app.subscriptions WHERE psychologist_id=$1',[A.id])).rows[0];
    expect(sub.status).toBe('TRIALING');expect(sub.trial_ends_at.getTime()-sub.trial_started_at.getTime()).toBe(30*86400000);
    expect(await snapshot()).toEqual(before);
    expect(await activeCount(A.id)).toBe(4);
    // B continua BETA (encerramento individual) e as contas seguem entrando.
    expect((await db.admin.query('SELECT status FROM app.subscriptions WHERE psychologist_id=$1',[B.id])).rows[0].status).toBe('BETA');
    expect((await call('GET','/me',A)).statusCode).toBe(200);
    const ent=(await call('GET','/subscriptions/me/entitlements',A)).json() as {PATIENT_LIMIT:number};expect(ent.PATIENT_LIMIT).toBe(config.TRIAL_PATIENT_LIMIT);// limite de Trial vigente
    expect((await call('GET','/psychologist/patients',A)).json()).toHaveLength(4);
    expect((await call('GET','/psychologist/dashboard',A)).statusCode).toBe(200);
  });
});
