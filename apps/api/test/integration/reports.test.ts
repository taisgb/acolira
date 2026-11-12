import { ReportService } from '../../src/modules/reports/service.js';
import * as pdf from '../../src/modules/reports/pdf.js';

import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect,vi } from 'vitest';
import { createTestDatabase } from './helpers/database.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { totp } from '../../src/modules/admin/totp.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { AnalyticsRepository } from '../../src/modules/analytics/repository.js';

import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { buildApp } from '../../src/app.js';
import type { Identity } from '../../src/security/authentication.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password=randomBytes(24).toString('hex'),joy='01996c00-0000-7000-8000-000000000001',anxiety='01996c00-0000-7000-8000-000000000005';
const query={from:'2020-01-11',to:'2020-01-21'};
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,reports:ReportService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;identity:Identity;token:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});reports=new ReportService(new AnalyticsRepository(db.runtime),care.entitlements);});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care,reports,checkDatabase:async()=>{}});});
afterEach(async()=>{vi.restoreAllMocks();await app.close();});afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'):Promise<User>{const email=`analytics-${v7()}@example.com`;await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password),verified=await auth.authenticate(`Bearer ${pair.accessToken}`);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);/* Fixtures de fronteira em UTC: pacientes de teste ficam no fuso UTC (manual), logo a data local coincide com a data UTC. */if(role==='PATIENT')await db.admin.query("UPDATE app.users SET time_zone='UTC',time_zone_source='MANUAL' WHERE id=$1",[verified.identity.userId]);if(role==='PSYCHOLOGIST')await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[verified.identity.userId]);return {id:verified.identity.userId,identity:verified.identity,token:pair.accessToken};}
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-11T00:00:00Z','2020-01-11T00:00:00Z')",[id,psych.id,patient.id]);return id;}
async function record(patient:User,at:string,intensity:number,emotionId=joy){return care.records.create(patient.identity,{contextTags:['OTHER'],emotionId,intensity,occurredAt:at,context:'PRIVATE CONTEXT '+v7()});}
async function fixture(){const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=await link(psych,patient);const records=[];
 for(const [at,intensity,emotion] of [['2020-01-01T12:00:00Z',2,joy],['2020-01-10T23:59:59Z',4,anxiety],['2020-01-11T00:00:00Z',1,joy],['2020-01-12T12:00:00Z',3,anxiety],['2020-01-20T23:59:59Z',5,anxiety],['2020-01-21T00:00:00Z',5,joy]] as const)records.push(await record(patient,at,intensity,emotion));
 return {psych,patient,relationship,records};}
const request=(actor:User,patientId:string,q=query)=>app.inject({url:`/api/v1/psychologist/patients/${patientId}/reports.pdf?${new URLSearchParams(q)}`,headers:{authorization:`Bearer ${actor.token}`}});
async function allowHistory(patient:User,relationship:string){await care.relationships.setConsent(patient.identity,relationship,'ALL_HISTORY');}
async function plan(psych:User,code:string){await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE id=$1",[psych.id,code]);}

describe.sequential('authorized descriptive PDF reports',()=>{
 it.each(['PROFESSIONAL','ADVANCED'])('exports valid private PDF for %s, with the same authorized metrics and content-free audit',async code=>{
  const f=await fixture();await plan(f.psych,code);const render=vi.spyOn(pdf,'renderReport');
  const response=await request(f.psych,f.patient.id);expect(response.statusCode,response.body).toBe(200);
  expect(response.rawPayload.subarray(0,5).toString()).toBe('%PDF-');expect(response.headers['content-type']).toContain('application/pdf');
  expect(response.headers['cache-control']).toBe('private, no-store');expect(response.headers['content-disposition']).toBe('attachment; filename="acolira-acompanhamento.pdf"');
  const view=render.mock.calls[0]![0];expect(view.summary).toMatchObject({recordCount:3,meanIntensity:3});if(code==='ADVANCED')expect(view).toHaveProperty('taxonomy');else expect(view).not.toHaveProperty('taxonomy');expect(JSON.stringify(view)).not.toContain('PRIVATE CONTEXT');
  const audit=(await db.admin.query("SELECT action,metadata_safe FROM app.audit_logs WHERE actor_user_id=$1 AND action='PDF_REPORT_DATA_READ'",[f.psych.id])).rows;
  expect(audit).toEqual([{action:'PDF_REPORT_DATA_READ',metadata_safe:{}}]);
 });
 it('denies Essential, PDF-disabled custom plans and expired subscriptions without rendering',async()=>{
  const f=await fixture(),render=vi.spyOn(pdf,'renderReport');await plan(f.psych,'ESSENTIAL');expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);
  await plan(f.psych,'PROFESSIONAL');
  try {await db.admin.query("UPDATE app.plan_features SET enabled=false WHERE plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL') AND feature='PDF_REPORTS'");expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);}
  finally {await db.admin.query("UPDATE app.plan_features SET enabled=true WHERE plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL') AND feature='PDF_REPORTS'");}
  await db.admin.query("UPDATE app.subscriptions SET current_period_end=now()-interval '1 hour',current_period_start=now()-interval '30 days' WHERE id=$1",[f.psych.id]);expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);expect(render).not.toHaveBeenCalled();
 });
 it('does not grant advanced analytics through PDF_REPORTS alone',async()=>{
  const f=await fixture();await plan(f.psych,'PROFESSIONAL');const render=vi.spyOn(pdf,'renderReport');
  try {await db.admin.query("UPDATE app.plan_features SET enabled=false WHERE plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL') AND feature='ADVANCED_ANALYTICS'");
   expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);expect(render).not.toHaveBeenCalled();
  } finally {await db.admin.query("UPDATE app.plan_features SET enabled=true WHERE plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL') AND feature='ADVANCED_ANALYTICS'");}
 });
 it('immediately excludes revoked history and denies ended links, without mixing other patients',async()=>{
  const f=await fixture(),render=vi.spyOn(pdf,'renderReport'),other=await user('PATIENT');await link(f.psych,other);await record(other,'2020-01-12T12:00:00Z',5);
  const range={from:'2020-01-01',to:'2020-01-21'},read=()=>request(f.psych,f.patient.id,range);
  await read();expect(render.mock.lastCall![0].summary.recordCount).toBe(3);
  await allowHistory(f.patient,f.relationship);await read();expect(render.mock.lastCall![0].summary.recordCount).toBe(5);
  await care.relationships.setConsent(f.patient.identity,f.relationship,'NONE');await read();expect(render.mock.lastCall![0].summary.recordCount).toBe(3);
  await care.records.remove(f.patient.identity,f.records[2]!.id,{expectedVersion:f.records[2]!.version});await read();expect(render.mock.lastCall![0].summary.recordCount).toBe(2);
  await care.relationships.end(f.patient.identity,f.relationship);expect((await read()).statusCode).toBe(404);
  const next=await user('PSYCHOLOGIST');await link(next,f.patient);await request(next,f.patient.id,range);expect(render.mock.lastCall![0].summary.recordCount).toBe(2);
 });
 it('denies unauthenticated, patient, unrelated psychologist and MFA administrator, including direct SQL audit',async()=>{
  const f=await fixture(),other=await user('PSYCHOLOGIST'),render=vi.spyOn(pdf,'renderReport');
  expect((await request(other,f.patient.id)).statusCode).toBe(404);expect((await request(f.patient,f.patient.id)).statusCode).toBe(403);
  expect((await app.inject({url:'/api/v1/psychologist/patients/'+f.patient.id+'/reports.pdf?from=2020-01-11&to=2020-01-21',headers:{'x-user-id':f.psych.id,'x-role':'PSYCHOLOGIST'}})).statusCode).toBe(401);
  const email='admin-'+v7()+'@example.com',enrollment=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Admin'}),secret=new URL(enrollment.otpauthUri).searchParams.get('secret')!;
  const pair=await admin.login(email,password,totp(secret,Math.floor(Date.now()/30000))),verified=await auth.authenticate('Bearer '+pair.accessToken),actor={id:enrollment.userId,identity:verified.identity,token:pair.accessToken};
  expect((await request(actor,f.patient.id)).statusCode).toBe(403);expect(render).not.toHaveBeenCalled();
  for(const denied of [actor,other,f.patient])expect((await withIdentity(db.runtime,denied.identity,c=>c.query('SELECT care_api.audit_report($1) AS allowed',[f.patient.id]))).rows[0].allowed).toBe(false);
  expect((await withIdentity(db.runtime,other.identity,c=>c.query('SELECT count(*)::int AS n FROM app.emotional_records WHERE patient_id=$1',[f.patient.id]))).rows[0].n).toBe(0);
 });
 it('rejects invalid dates and unknown fields, emits insufficient data, and limits repeated exports',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT');await link(psych,patient);const render=vi.spyOn(pdf,'renderReport');
  for(const q of [{from:'2020-02-30',to:'2020-03-02'},{from:'2020-01-01',to:'2021-01-02'}])expect((await request(psych,patient.id,q)).statusCode).toBe(400);
  expect((await request(psych,patient.id,{...query,timezone:'America/Bahia'} as typeof query)).statusCode).toBe(400);
  expect((await request(psych,patient.id)).statusCode).toBe(200);expect(render.mock.lastCall![0].summary).toMatchObject({recordCount:0,meanIntensity:null,dataStatus:'INSUFFICIENT_DATA'});
  for(let i=0;i<6;i++)expect((await request(psych,patient.id)).statusCode).toBe(200);
  expect((await request(psych,patient.id)).statusCode).toBe(429);
 });
});
