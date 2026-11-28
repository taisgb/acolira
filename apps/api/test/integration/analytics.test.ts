import { GoalService } from '../../src/modules/goals/service.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import taxonomy from '../fixtures/official-emotions.json' with { type:'json' };
import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect } from 'vitest';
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
import { AnalyticsService } from '../../src/modules/analytics/service.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { buildApp } from '../../src/app.js';
import type { Identity } from '../../src/security/authentication.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password=randomBytes(24).toString('hex'),joy='01996c00-0000-7000-8000-000000000001',anxiety='01996c00-0000-7000-8000-000000000005';
const query={from:'2020-01-11',to:'2020-01-21'};
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,analytics:AnalyticsService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;identity:Identity;token:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});analytics=new AnalyticsService(new AnalyticsRepository(db.runtime),care.entitlements);});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care,analytics,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'):Promise<User>{const email=`analytics-${v7()}@example.com`;await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password),verified=await auth.authenticate(`Bearer ${pair.accessToken}`);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);/* Fixtures de fronteira em UTC: pacientes de teste ficam no fuso UTC (manual), logo a data local coincide com a data UTC. */if(role==='PATIENT')await db.admin.query("UPDATE app.users SET time_zone='UTC',time_zone_source='MANUAL' WHERE id=$1",[verified.identity.userId]);if(role==='PSYCHOLOGIST')await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED'),status='ACTIVE',amount=14990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[verified.identity.userId]);return {id:verified.identity.userId,identity:verified.identity,token:pair.accessToken};}
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-11T00:00:00Z','2020-01-11T00:00:00Z')",[id,psych.id,patient.id]);return id;}
async function record(patient:User,at:string,intensity:number,emotionId=joy){return care.records.create(patient.identity,{contextTags:['OTHER'],emotionId,intensity,occurredAt:at,context:'PRIVATE CONTEXT '+v7()});}
async function fixture(){const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=await link(psych,patient);const records=[];
 for(const [at,intensity,emotion] of [['2020-01-01T12:00:00Z',2,joy],['2020-01-10T23:59:59Z',4,anxiety],['2020-01-11T00:00:00Z',1,joy],['2020-01-12T12:00:00Z',3,anxiety],['2020-01-20T23:59:59Z',5,anxiety],['2020-01-21T00:00:00Z',5,joy]] as const)records.push(await record(patient,at,intensity,emotion));
 return {psych,patient,relationship,records};}
const request=(actor:User,patientId:string,advanced=false,q=query)=>app.inject({url:`/api/v1/psychologist/patients/${patientId}/analytics/${advanced?'advanced':'summary'}?${new URLSearchParams(q)}`,headers:{authorization:`Bearer ${actor.token}`}});
async function allowHistory(patient:User,relationship:string){await care.relationships.setConsent(patient.identity,relationship,'ALL_HISTORY');}
describe.sequential('analytics never bypasses individual authorization',()=>{
 it('computes variant and valence distributions from the exact authorized records, without merging equal variant codes',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT');await link(psych,patient);
  const selections=[['JOY','CONTENTMENT',1],['JOY','CONTENTMENT',5],['ANXIETY',null,2],['ANXIETY','WORRY',4],['SADNESS','DISAPPOINTMENT',3],['FRUSTRATION','DISAPPOINTMENT',5]] as const;
  for(const [code,variant,intensity] of selections){const parent=taxonomy.find(e=>e.code===code)!;await care.records.create(patient.identity,{contextTags:['OTHER'],emotionId:parent.id,emotionVariantId:parent.variants.find(v=>v.code===variant)?.id??null,intensity,occurredAt:'2020-01-12T12:00:00Z'});}
  const result=await request(psych,patient.id,true);expect(result.statusCode,result.body).toBe(200);const view=result.json(),detail=view.taxonomy;
  const individual=await care.records.shared(psych.identity,patient.id,{limit:100,offset:0});expect(detail.recordCount).toBe(individual.length);expect(detail.recordCount).toBe(6);expect(view.summary.recordCount).toBe(6);expect(view.summary.meanIntensity).toBe(3.3333);
  expect(detail.withoutVariantCount).toBe(1);expect(detail.variantFrequencies).toHaveLength(4);
  expect(detail.variantFrequencies.find((v:{code:string})=>v.code==='WORRY')).toMatchObject({recordCount:1,percentageOfRecords:16.6667,percentageWithinEmotion:50,meanIntensity:4});
  expect(detail.variantFrequencies.filter((v:{code:string})=>v.code==='DISAPPOINTMENT')).toHaveLength(2);
  expect(detail.valenceDistribution).toEqual([{valence:'POSITIVE',recordCount:2,percentage:33.3333,meanIntensity:3},{valence:'NEGATIVE',recordCount:4,percentage:66.6667,meanIntensity:3.5},{valence:'UNCLASSIFIED',recordCount:0,percentage:0,meanIntensity:null}]);
  expect((await request(psych,patient.id)).json()).not.toHaveProperty('taxonomy');expect(result.headers['cache-control']).toBe('no-store');
 });
 it('removes historical variant data after consent revocation, excludes other patients, and denies ended links',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),other=await user('PSYCHOLOGIST'),outsider=await user('PATIENT'),rel=await link(psych,patient);await link(other,outsider);
  const parent=taxonomy.find(e=>e.code==='ANXIETY')!,variant=parent.variants.find(v=>v.code==='WORRY')!;
  for(const [actor,at] of [[patient,'2020-01-01T12:00:00Z'],[patient,'2020-01-12T12:00:00Z'],[outsider,'2020-01-12T12:00:00Z']] as const)await care.records.create(actor.identity,{contextTags:['OTHER'],emotionId:parent.id,emotionVariantId:variant.id,intensity:4,occurredAt:at});
  const range={from:'2020-01-01',to:'2020-01-21'},read=()=>request(psych,patient.id,true,range);
  expect((await read()).json().taxonomy.variantFrequencies[0].recordCount).toBe(1);await allowHistory(patient,rel);expect((await read()).json().taxonomy.variantFrequencies[0].recordCount).toBe(2);
  await care.relationships.setConsent(patient.identity,rel,'NONE');expect((await read()).json().taxonomy.variantFrequencies[0].recordCount).toBe(1);
  expect((await request(other,patient.id,true,range)).statusCode).toBe(404);expect((await request(psych,outsider.id,true,range)).statusCode).toBe(404);
  await care.relationships.end(patient.identity,rel);expect((await read()).statusCode).toBe(404);expect((await care.records.list(patient.identity,{limit:100,offset:0}))).toHaveLength(2);
 });
 it('keeps retired variants in historical aggregates and removes edited or deleted records immediately',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT');await link(psych,patient);const parent=taxonomy.find(e=>e.code==='ANXIETY')!,variant=parent.variants.find(v=>v.code==='WORRY')!;
  const item=await care.records.create(patient.identity,{contextTags:['OTHER'],emotionId:parent.id,emotionVariantId:variant.id,intensity:5,occurredAt:'2020-01-12T12:00:00Z'});
  try {
   await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[variant.id]);
   const retired=(await request(psych,patient.id,true)).json().taxonomy;expect(retired.dataStatus).toBe('HAS_RECORDS');expect(retired.variantFrequencies[0]).toMatchObject({code:'WORRY',recordCount:1,meanIntensity:5});
   await care.records.update(patient.identity,item.id,{emotionVariantId:null,expectedVersion:item.version});const cleared=(await request(psych,patient.id,true)).json().taxonomy;expect(cleared.withoutVariantCount).toBe(1);expect(cleared.variantFrequencies).toEqual([]);
   await care.records.remove(patient.identity,item.id,{expectedVersion:item.version+1});const empty=(await request(psych,patient.id,true)).json().taxonomy;expect(empty).toMatchObject({dataStatus:'INSUFFICIENT_DATA',recordCount:0,withoutVariantCount:0,variantFrequencies:[]});expect(empty.valenceDistribution.every((v:{percentage:number|null;meanIntensity:number|null})=>v.percentage===null&&v.meanIntensity===null)).toBe(true);
  } finally {await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[variant.id]);}
 });
 it('aggregates exactly individually authorized records with UTC boundaries and no content',async()=>{
  const f=await fixture();await new SessionItemService(db.runtime,crypto,null).text(f.patient.identity,'SESSION NOTE NOT IN ANALYTICS');
  const r=await request(f.psych,f.patient.id);expect(r.statusCode,r.body).toBe(200);const view=r.json();
  const individual=(await care.records.shared(f.psych.identity,f.patient.id,{limit:100,offset:0})).filter(e=>e.occurredAt>='2020-01-11T00:00:00.000Z'&&e.occurredAt<'2020-01-21T00:00:00.000Z');
  expect(view.summary.recordCount).toBe(individual.length);expect(view.summary.meanIntensity).toBe(individual.reduce((n,e)=>n+e.intensity,0)/individual.length);
  expect(view.summary.recordCount).toBe(3);expect(view.summary.frequencies.find((x:{code:string})=>x.code==='ANXIETY')).toMatchObject({count:2,percentage:66.6667,meanIntensity:4});
  expect(view.daily.find((x:{date:string})=>x.date==='2020-01-13')).toMatchObject({recordCount:0,meanIntensity:null});expect(r.headers['cache-control']).toBe('no-store');
  for(const forbidden of ['PRIVATE CONTEXT','SESSION NOTE','context_encrypted','ciphertext','content','audio','diagnosis','riskLevel'])expect(r.body).not.toContain(forbidden);
 });
 it('denies a psychologist without an active link, including another professionals patient',async()=>{
  const f=await fixture(),other=await user('PSYCHOLOGIST'),otherPatient=await user('PATIENT');await link(other,otherPatient);await record(otherPatient,'2020-01-12T12:00:00Z',5);
  expect((await request(other,f.patient.id)).statusCode).toBe(404);expect((await request(f.psych,otherPatient.id,true)).statusCode).toBe(404);expect((await request(f.psych,v7())).statusCode).toBe(404);
  expect((await request(f.psych,f.patient.id)).json().summary.recordCount).toBe(3);
 });
 it('excludes prior records without consent, includes them after grant, and immediately removes them after revocation',async()=>{
  const f=await fixture(),range={from:'2020-01-01',to:'2020-01-21'};
  const before=await request(f.psych,f.patient.id,false,range);expect(before.json().summary.recordCount).toBe(3);expect(before.json().window.historyComplete).toBe(false);
  await allowHistory(f.patient,f.relationship);expect((await request(f.psych,f.patient.id,false,range)).json().summary.recordCount).toBe(5);
  const advanced=await request(f.psych,f.patient.id,true);expect(advanced.statusCode,advanced.body).toBe(200);expect(advanced.json().previous.summary.recordCount).toBe(2);expect(advanced.json().comparison).toMatchObject({status:'COMPARABLE',recordCountDelta:1,meanIntensityDelta:0});
  expect(advanced.json().variability.intensityStandardDeviation).toBe(1.633);
  await care.relationships.setConsent(f.patient.identity,f.relationship,'NONE');
  expect((await request(f.psych,f.patient.id,false,range)).json().summary.recordCount).toBe(3);const revoked=await request(f.psych,f.patient.id,true);expect(revoked.json().previous.summary.recordCount).toBe(0);expect(revoked.json().comparison.status).toBe('PARTIAL_HISTORY');
 });
 it('denies aggregates immediately after the relationship ends while the patient keeps records',async()=>{
  const f=await fixture();await allowHistory(f.patient,f.relationship);expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(200);
  await care.relationships.end(f.patient.identity,f.relationship);expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(404);expect((await request(f.psych,f.patient.id)).statusCode).toBe(404);expect((await care.records.list(f.patient.identity,{limit:100,offset:0})).length).toBe(6);
 });
 it('does not inherit old historical consent when the patient links to another psychologist',async()=>{
  const f=await fixture();await allowHistory(f.patient,f.relationship);await care.relationships.end(f.patient.identity,f.relationship);
  const next=await user('PSYCHOLOGIST');await link(next,f.patient);expect((await request(next,f.patient.id,false,{from:'2020-01-01',to:'2020-01-21'})).json().summary.recordCount).toBe(3);
  expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(404);
 });
 it('restricts all reports to Professional+, and advanced exploration to Advanced+',async()=>{
  const f=await fixture();
  expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(200);
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),amount=8990 WHERE id=$1",[f.psych.id]);
  expect((await request(f.psych,f.patient.id)).statusCode).toBe(200);
  expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(403);
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL'),amount=4990 WHERE id=$1",[f.psych.id]);
  const basic=await request(f.psych,f.patient.id),advanced=await request(f.psych,f.patient.id,true);
  expect(basic.statusCode).toBe(403);expect(basic.json().code).toBe('FEATURE_NOT_AVAILABLE');
  expect(advanced.statusCode).toBe(403);expect(advanced.json().code).toBe('FEATURE_NOT_AVAILABLE');
  await expect(analytics.get(f.psych.identity,f.patient.id,query,true)).rejects.toMatchObject({statusCode:403});
  expect((await withIdentity(db.runtime,f.psych.identity,c=>c.query('SELECT care_api.audit_analytics($1,true) AS allowed',[f.patient.id]))).rows[0].allowed).toBe(false);
 });
 it('revokes all professional analytics on subscription expiry',async()=>{
  const f=await fixture();expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(200);
  await db.admin.query("UPDATE app.subscriptions SET trial_ends_at=trial_started_at+interval '1 millisecond',trial_started_at=now()-interval '1 day' WHERE id=$1",[f.psych.id]);
  await db.admin.query("UPDATE app.subscriptions SET current_period_start=now()-interval '30 days',current_period_end=now()-interval '1 hour' WHERE id=$1",[f.psych.id]);
  expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(403);
 });
 it('denies patients and an actual MFA-authenticated administrator',async()=>{
  const f=await fixture();expect((await request(f.patient,f.patient.id,true)).statusCode).toBe(403);
  const email=`admin-${v7()}@example.com`,enrollment=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Admin'}),secret=new URL(enrollment.otpauthUri).searchParams.get('secret')!;
  const pair=await admin.login(email,password,totp(secret,Math.floor(Date.now()/30000)));const verified=await auth.authenticate(`Bearer ${pair.accessToken}`);const actor={id:enrollment.userId,identity:verified.identity,token:pair.accessToken};
  expect((await overviewRequest(actor,f.patient.id)).statusCode).toBe(403);expect((await request(actor,f.patient.id)).statusCode).toBe(403);expect((await request(actor,f.patient.id,true)).statusCode).toBe(403);
  expect((await withIdentity(db.runtime,actor.identity,c=>c.query('SELECT count(*)::int AS n FROM app.emotional_records WHERE patient_id=$1',[f.patient.id]))).rows[0].n).toBe(0);
  expect((await withIdentity(db.runtime,actor.identity,c=>c.query('SELECT care_api.audit_analytics($1,true) AS allowed',[f.patient.id]))).rows[0].allowed).toBe(false);
 });
 it('returns insufficient data without zero imputation or fabricated comparisons',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=await link(psych,patient);await allowHistory(patient,relationship);
  const empty=await request(psych,patient.id,true);expect(empty.statusCode,empty.body).toBe(200);expect(empty.json().summary).toMatchObject({dataStatus:'INSUFFICIENT_DATA',recordCount:0,meanIntensity:null});expect(empty.json().anxiety.percentage).toBeNull();expect(empty.json().comparison.status).toBe('INSUFFICIENT_DATA');
  await record(patient,'2020-01-12T00:00:00Z',5,anxiety);const one=await request(psych,patient.id,true);expect(one.json().summary.meanIntensity).toBe(5);expect(one.json().variability).toMatchObject({status:'INSUFFICIENT_DATA',intensityStandardDeviation:null});expect(one.json().comparison.meanIntensityDelta).toBeNull();
 });
 it('updates immediately for edited/deleted records and never mixes another patient into the aggregate',async()=>{
  const f=await fixture(),other=await user('PATIENT');await link(f.psych,other);await record(other,'2020-01-12T00:00:00Z',5);
  await care.records.update(f.patient.identity,f.records[2]!.id,{intensity:4,expectedVersion:f.records[2]!.version});expect((await request(f.psych,f.patient.id)).json().summary.meanIntensity).toBe(4);
  await care.records.remove(f.patient.identity,f.records[4]!.id,{expectedVersion:f.records[4]!.version});const r=await request(f.psych,f.patient.id);expect(r.json().summary).toMatchObject({recordCount:2,meanIntensity:3.5});
 });
 it('uses exact consent and UTC boundaries including timestamps with offsets',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=await link(psych,patient);
  await db.admin.query("UPDATE app.psychologist_patient_relationships SET started_at='2020-01-11T12:00:00Z',history_access_from='2020-01-11T12:00:00Z' WHERE id=$1",[relationship]);
  await record(patient,'2020-01-11T08:59:59-03:00',5);await record(patient,'2020-01-11T09:00:00-03:00',2);await record(patient,'2020-01-20T21:00:00-03:00',5);
  const r=await request(psych,patient.id);expect(r.statusCode,r.body).toBe(200);expect(r.json().summary.recordCount).toBe(1);expect(r.json().daily[0].coverage).toBe('PARTIAL_HISTORY');expect(r.json().window.effectiveFrom).toBe('2020-01-11T12:00:00.000Z');
 });
 it('validates dates, duration, unknown fields and identity spoofing',async()=>{
  const f=await fixture(),path=`/api/v1/psychologist/patients/${f.patient.id}/analytics/summary`;
  for(const params of ['from=2020-02-30&to=2020-03-03','from=2020-01-11&to=2020-01-11','from=2020-01-01&to=2021-01-02','from=2020-01-01&to=2099-01-01','from=2020-01-01&to=2020-01-11&patientId='+v7(),'from=2020-01-01T00:00:00Z&to=2020-01-11'])expect((await app.inject({url:path+'?'+params,headers:{authorization:`Bearer ${f.psych.token}`}})).statusCode).toBe(400);
  expect((await app.inject({url:path+'?from=2020-01-11&to=2020-01-21',headers:{'x-user-id':f.psych.id,'x-role':'PSYCHOLOGIST'}})).statusCode).toBe(401);
 });
 it('retains record totals when a historical emotion label is retired',async()=>{
  const f=await fixture();try{await db.admin.query('UPDATE app.emotions SET is_active=false WHERE id=$1',[anxiety]);const r=await request(f.psych,f.patient.id,true);expect(r.statusCode,r.body).toBe(200);expect(r.json().summary.recordCount).toBe(3);expect(r.json().anxiety).toMatchObject({dataStatus:'HAS_RECORDS',unclassifiedRecords:0,percentage:66.6667});}
  finally{await db.admin.query('UPDATE app.emotions SET is_active=true WHERE id=$1',[anxiety]);}
 });
 it('bounds expensive queries, sanitizes timeout, and releases the pooled transaction',async()=>{
  const f=await fixture(),lock=await db.admin.connect();
  try{await lock.query('BEGIN');await lock.query('LOCK TABLE app.emotional_records IN ACCESS EXCLUSIVE MODE');
   const response=await request(f.psych,f.patient.id);expect(response.statusCode,response.body).toBe(503);expect(response.json().code).toBe('ANALYTICS_TIMEOUT');expect(response.body).not.toContain('SELECT');
  }finally{await lock.query('ROLLBACK');lock.release();}
  expect((await request(f.psych,f.patient.id)).statusCode).toBe(200);
 });
 it('audits successful reads without metric values and resets transactional timeout/context',async()=>{
  const f=await fixture();await request(f.psych,f.patient.id);await request(f.psych,f.patient.id,true);
  const rows=(await db.admin.query("SELECT action,metadata_safe FROM app.audit_logs WHERE actor_user_id=$1 AND action IN ('ANALYTICS_SUMMARY_READ','ADVANCED_ANALYTICS_READ') ORDER BY action",[f.psych.id])).rows;expect(rows).toEqual([{action:'ADVANCED_ANALYTICS_READ',metadata_safe:{}},{action:'ANALYTICS_SUMMARY_READ',metadata_safe:{}}]);
  expect((await withIdentity(db.runtime,f.patient.identity,c=>c.query("SELECT current_setting('statement_timeout') AS timeout,app.current_app_role() AS role"))).rows[0]).toEqual({timeout:'0',role:'PATIENT'});
 });
});


describe('expanded analytics and consensual goals',()=>{
 it('gates structured contexts by premium plan and explicit revocable record authorization',async()=>{
  const f=await fixture();
  const record=await care.records.create(f.patient.identity,{emotionId:anxiety,intensity:4,occurredAt:'2020-01-13T15:00:00Z',context:'Do not infer anything from this text',contextTags:['WORK','SLEEP'],contextAnalysisAllowed:true});
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL') WHERE psychologist_id=$1",[f.psych.id]);
  const professional=await analytics.get(f.psych.identity,f.patient.id,query,false);
  expect(professional.contextCounts).toMatchObject([{tag:'OTHER',recordCount:3},{tag:'SLEEP',recordCount:1},{tag:'WORK',recordCount:1}]);
  await expect(analytics.get(f.psych.identity,f.patient.id,query,true)).rejects.toMatchObject({statusCode:403});
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED') WHERE psychologist_id=$1",[f.psych.id]);
  const expanded=await analytics.get(f.psych.identity,f.patient.id,query,true);
  expect(expanded).toMatchObject({contextCoverage:{recordsWithSharedTags:4}});
  if(!('contexts' in expanded))throw new Error('Advanced result required');
  expect(expanded.contexts?.map(c=>c.tag)).toEqual(['OTHER','SLEEP','WORK']);
  // Historical revocations must not be overwritten by the new default,
  // but new edits cannot disable sharing of mandatory categories.
  const updated=await care.records.update(f.patient.identity,record.id,{expectedVersion:record.version,contextTags:['FAMILY']});
  expect(updated.contextTags).toEqual(['FAMILY']);
  const shared=await care.records.shared(f.psych.identity,f.patient.id,{limit:100,offset:0},record.id);
  expect(shared[0]?.contextTags).toEqual(['FAMILY']);
  const after=await analytics.get(f.psych.identity,f.patient.id,query,true);
  expect(after).toMatchObject({contextCoverage:{recordsWithSharedTags:4}});
 });
 it('DB-006: encontra e opera meta ativa antiga fora da janela de 100 metas, sem ampliar acesso',async()=>{
  const f=await fixture(),other=await user('PATIENT');
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED') WHERE psychologist_id=$1",[f.psych.id]);
  const goals=new GoalService(db.runtime,crypto);
  const {id}=await goals.create(f.psych.identity,f.patient.id,{title:'Meta antiga',measurement:'Minutos',unit:'minutos',baseline:0,target:15});
  await goals.status(f.patient.identity,id,{status:'ACTIVE',expectedVersion:1});
  // A criptografia amarra o id da meta (AAD): cada clone precisa de definicao cifrada com o proprio id.
  const clones=await Promise.all(Array.from({length:100},async(_,n)=>{const cid=v7();return {id:cid,n:n+1,def:await crypto.encrypt(JSON.stringify({title:'Meta recente',measurement:'Minutos',unit:'minutos',baseline:0,target:15}),{resource:'care-goal',patientId:f.patient.id,id:cid})};}));
  await db.admin.query("INSERT INTO app.care_goals SELECT (jsonb_populate_record(NULL::app.care_goals,to_jsonb(g)||jsonb_build_object('id',x.id,'status','WITHDRAWN','created_at',now()+make_interval(secs=>x.n),'definition_encrypted',x.def))).* FROM app.care_goals g,jsonb_to_recordset($2::jsonb) AS x(id uuid,n int,def jsonb) WHERE g.id=$1",[id,JSON.stringify(clones)]);
  expect((await goals.list(f.patient.identity)).some(g=>g.id===id)).toBe(false);
  expect((await goals.getById(f.patient.identity,null,id))?.id).toBe(id);
  await expect(goals.observe(f.patient.identity,id,{value:7})).resolves.toHaveProperty('id');
  const current=await goals.getById(f.psych.identity,f.patient.id,id);
  await expect(goals.update(f.psych.identity,f.patient.id,id,{title:'Meta antiga revisada',measurement:'Minutos',unit:'minutos',baseline:0,target:15,expectedVersion:current!.version})).resolves.toBeUndefined();
  // Negativos: outro paciente, outra psicologa e perfil nao autorizado nao enxergam a meta.
  expect(await goals.getById(other.identity,null,id)).toBeUndefined();
  await expect(goals.getById(f.psych.identity,other.id,id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
  await expect(goals.getById({...f.psych.identity,role:'ADMIN'},f.patient.id,id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
  await db.admin.query("UPDATE app.subscriptions SET status='EXPIRED' WHERE psychologist_id=$1",[f.psych.id]);
  await expect(goals.getById(f.psych.identity,f.patient.id,id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
 });
 it('requires patient acceptance, encrypts goals, isolates people and retains patient ownership after withdrawal or plan expiry',async()=>{
  const f=await fixture(),other=await user('PATIENT');
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED') WHERE psychologist_id=$1",[f.psych.id]);
  const goals=new GoalService(db.runtime,crypto);
  const {id}=await goals.create(f.psych.identity,f.patient.id,{title:'Objetivo combinado',measurement:'Minutos percebidos na atividade escolhida',unit:'minutos',baseline:0,target:15});
  await expect(goals.observe(f.patient.identity,id,{value:10})).rejects.toMatchObject({code:'RESOURCE_NOT_FOUND'});
  await expect(goals.status(other.identity,id,{status:'ACTIVE',expectedVersion:1})).rejects.toMatchObject({code:'RESOURCE_NOT_FOUND'});
  expect((await goals.list(other.identity))).toEqual([]);
  await goals.status(f.patient.identity,id,{status:'ACTIVE',expectedVersion:1});
  await expect(goals.status(f.patient.identity,id,{status:'WITHDRAWN',expectedVersion:1})).rejects.toMatchObject({code:'VERSION_CONFLICT'});
  await goals.observe(f.patient.identity,id,{value:10});
  expect((await goals.list(f.psych.identity,f.patient.id))[0]?.observations[0]).toMatchObject({value:10});
  expect(JSON.stringify((await db.admin.query('SELECT definition_encrypted FROM app.care_goals WHERE id=$1',[id])).rows)).not.toContain('Objetivo combinado');
  await expect(withIdentity(db.runtime,f.patient.identity,c=>c.query('SELECT * FROM app.care_goals'))).rejects.toMatchObject({code:'42501'});
  await goals.status(f.patient.identity,id,{status:'WITHDRAWN',expectedVersion:2});
  expect((await goals.list(f.psych.identity,f.patient.id))[0]?.observations).toEqual([]);
  expect((await goals.list(f.patient.identity))[0]?.observations[0]).toMatchObject({value:10});
  await db.admin.query("UPDATE app.subscriptions SET status='EXPIRED' WHERE psychologist_id=$1",[f.psych.id]);
  await expect(goals.list(f.psych.identity,f.patient.id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
  expect((await goals.list(f.patient.identity))[0]?.observations[0]).toMatchObject({value:10});
  expect((await goals.list(f.patient.identity,null,true))[0]?.observations[0]).toMatchObject({value:10});
  await expect(goals.list({...f.psych.identity,role:'ADMIN'},f.patient.id)).rejects.toMatchObject({code:'ACCESS_DENIED'});
 });
});

const overviewRequest=(actor:User,patientId:string,q=query)=>app.inject({url:`/api/v1/psychologist/patients/${patientId}/analytics/overview?${new URLSearchParams(q)}`,headers:{authorization:`Bearer ${actor.token}`}});
it('serves the basic overview for all plans without exposing paid analytics and preserves isolation',async()=>{
 const f=await fixture(),other=await user('PSYCHOLOGIST');
 for(const code of ['ESSENTIAL','PROFESSIONAL','ADVANCED','TRIAL','GUEST','BETA']){
  await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2),status='ACTIVE' WHERE psychologist_id=$1",[f.psych.id,code]);
  const r=await overviewRequest(f.psych,f.patient.id);expect(r.statusCode,r.body).toBe(200);
  expect(r.json().summary.recordCount).toBe(3);expect(r.headers['cache-control']).toBe('no-store');
  for(const key of ['meanIntensity','quality','contextCounts','patterns','taxonomy','variability','preparation'])expect(r.body).not.toContain(key);
  if(code==='ESSENTIAL'){expect((await request(f.psych,f.patient.id)).statusCode).toBe(403);expect((await request(f.psych,f.patient.id,true)).statusCode).toBe(403);}
 }
 expect((await overviewRequest(other,f.patient.id)).statusCode).toBe(404);
 expect((await overviewRequest(f.patient,f.patient.id)).statusCode).toBe(403);
 await allowHistory(f.patient,f.relationship);
 expect((await overviewRequest(f.psych,f.patient.id,{from:'2020-01-01',to:query.to})).json().summary.recordCount).toBe(5);
 await care.relationships.setConsent(f.patient.identity,f.relationship,'NONE');
 expect((await overviewRequest(f.psych,f.patient.id,{from:'2020-01-01',to:query.to})).json().summary.recordCount).toBe(3);
 await care.relationships.end(f.psych.identity,f.relationship);
 expect((await overviewRequest(f.psych,f.patient.id)).statusCode).toBe(404);
});
