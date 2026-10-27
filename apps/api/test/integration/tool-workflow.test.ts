import {randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {ToolRepository} from '../../src/modules/tools/repository.js';
import {ToolService} from '../../src/modules/tools/service.js';
import {buildApp} from '../../src/app.js';
import type {Identity} from '../../src/security/authentication.js';
import {definitionSchema,type Step} from '../../src/modules/tools/definition.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {minimumAnswers} from './helpers/tool-answers.js';
import {validateAssignment} from '../../src/modules/tools/engine.js';
import {setTimeout as delay} from 'node:timers/promises';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test')),password=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,tools:ToolService,app:Awaited<ReturnType<typeof buildApp>>,version:string,steps:Step[];
type User={id:string;identity:Identity;token:string};
beforeAll(async()=>{
 db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});tools=new ToolService(new ToolRepository(db.runtime),crypto,care.entitlements);
 const row=(await db.migrator.query("SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE t.code='TCC-001' AND v.version='1.0'")).rows[0];
 version=row.id;steps=definitionSchema.parse(row.definition).steps;});
beforeEach(async()=>{app=await buildApp(config,{auth,care,tools,checkDatabase:async()=>{}});});afterEach(async()=>{await app.close();});afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'):Promise<User>{const email=v7()+'@example.com';await auth.register({email,password,role,displayName:'Test'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);return {id:verified.identity.userId,identity:verified.identity,token:pair.accessToken};}
async function fixture(){const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=v7();await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych.id]);await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[psych.id]);await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-01','2020-01-01')",[relationship,psych.id,patient.id]);return {psych,patient,relationship};}
const req=(actor:User,method:'GET'|'POST'|'PATCH'|'PUT',url:string,payload?:object,key=v7())=>app.inject({method,url,headers:{authorization:'Bearer '+actor.token,'idempotency-key':key},...(payload?{payload}:{})});
it('assigns idempotently, isolates patients, starts from an owned record and completes immutable answers',async()=>{
 const f=await fixture(),outsider=await user('PATIENT'),key=v7(),body={toolVersionId:version,customInstruction:'PRIVATE INSTRUCTION'};
 const assign=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,body,key);expect(assign.statusCode,assign.body).toBe(201);
 const retry=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,body,key);expect(retry.json().id).toBe(assign.json().id);
 expect((await req(f.psych,'POST',`/api/v1/psychologist/patients/${outsider.id}/tool-assignments`,body)).statusCode).toBe(404);
 const record=await care.records.create(f.patient.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:4,context:'PRIVATE CONTEXT',occurredAt:'2021-01-01T00:00:00Z'});
 const started=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:version,assignmentId:assign.json().id,sourceEmotionalRecordId:record.id});expect(started.statusCode,started.body).toBe(201);
 const id=started.json().id;expect(started.json().sourceContext).toMatchObject({status:'AVAILABLE',intensity:4,intensityScale:{min:1,max:5}});expect(started.json().applicableStepKeys).not.toContain('00B');
 expect((await req(outsider,'GET','/api/v1/tool-sessions/'+id)).statusCode).toBe(404);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:0,answers:[{stepId:steps[0]!.id,value:'forged'}]})).statusCode).toBe(400);
 const saveKey=v7(),save={revision:0,answers:[{stepId:steps.find(s=>s.key==='02')!.id,value:80},{stepId:steps.find(s=>s.key==='01')!.id,value:'PRIVATE THOUGHT'},{stepId:steps.find(s=>s.key==='06')!.id,value:'PRIVATE PERSPECTIVE'},{stepId:steps.find(s=>s.key==='07')!.id,value:60},{stepId:steps.find(s=>s.key==='08')!.id,value:5}]};const saved=await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,save,saveKey);expect(saved.statusCode,saved.body).toBe(200);expect(saved.json().revision).toBe(1);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,save,saveKey)).json().revision).toBe(1);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,save)).statusCode).toBe(409);
 const complete=await req(f.patient,'POST','/api/v1/tool-sessions/'+id+'/complete',{revision:1});expect(complete.statusCode,complete.body).toBe(200);expect(complete.json().status).toBe('COMPLETED');
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:2,answers:[]})).statusCode).toBe(409);
 expect(await care.records.get(f.patient.identity,record.id)).toEqual(record);
 const stored=(await db.admin.query('SELECT value_encrypted::text AS value FROM app.tool_answers WHERE session_id=$1',[id])).rows;expect(stored).toHaveLength(5);expect(stored[0].value).not.toContain('PRIVATE');
 await care.relationships.end(f.patient.identity,f.relationship);expect((await req(f.psych,'GET','/api/v1/tool-sessions/'+id)).statusCode).toBe(404);expect((await req(f.patient,'GET','/api/v1/tool-sessions/'+id)).statusCode).toBe(200);
});

async function definition(code:string){const r=(await db.migrator.query('SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE t.code=$1 AND v.version=\'1.0\'',[code])).rows[0];return {id:r.id as string,value:definitionSchema.parse(r.definition)};}
async function assigned(f:Awaited<ReturnType<typeof fixture>>,code:string,configuration:Record<string,unknown>={}){
 const d=await definition(code),r=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:d.id,configuration,customInstruction:'Instructions'});
 expect(r.statusCode,r.body).toBe(201);return {d,assignmentId:r.json().id as string};
}
async function started(f:Awaited<ReturnType<typeof fixture>>,code:string,configuration:Record<string,unknown>={}){
 const a=await assigned(f,code,configuration),r=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:a.d.id,assignmentId:a.assignmentId});expect(r.statusCode,r.body).toBe(201);return {...a,id:r.json().id as string};
}
async function saveValues(patient:User,s:{id:string;d:Awaited<ReturnType<typeof definition>>},values:Record<string,unknown>,revision=0){
 return req(patient,'PATCH','/api/v1/tool-sessions/'+s.id,{revision,answers:Object.entries(values).map(([k,value])=>({stepId:s.d.value.steps.find(x=>x.key===k)!.id,value}))});
}
it('allows the patient to close an old in-progress session after assignment cancellation without changing clinical answers',async()=>{
 const f=await fixture(),s=await started(f,'TE-001',{modes:[{id:'test-mode',label:'Mode'}]});
 const first=await saveValues(f.patient,s,{'01':'PRIVATE DRAFT'});
 expect(first.statusCode,first.body).toBe(200);
 const id=s.id;
 const before=(await db.admin.query('SELECT value_encrypted FROM app.tool_answers WHERE session_id=$1',[id])).rows;
 const cancel=await req(f.psych,'PATCH','/api/v1/tool-assignments/'+s.assignmentId,{status:'CANCELLED'});
 expect(cancel.statusCode,cancel.body).toBe(200);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:1,answers:[]})).statusCode).toBe(404);
 const outsider=await user('PATIENT');
 expect((await req(outsider,'PATCH','/api/v1/tool-sessions/'+id,{revision:1,answers:[],status:'ABANDONED'})).statusCode).toBe(404);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:1,answers:[{stepId:v7(),value:'FORGED'}],status:'ABANDONED'})).statusCode).toBe(400);
 const key=v7(),body={revision:1,answers:[],status:'ABANDONED'};
 const closed=await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,body,key);
 expect(closed.statusCode,closed.body).toBe(200);
 expect(closed.json().status).toBe('ABANDONED');
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,body,key)).json().status).toBe('ABANDONED');
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:2,answers:[]})).statusCode).toBe(409);
 const after=(await db.admin.query('SELECT value_encrypted FROM app.tool_answers WHERE session_id=$1',[id])).rows;
 expect(after).toEqual(before);
});
it('seeds idempotently and denies runtime publication',async()=>{
 const before=(await db.migrator.query('SELECT id,content_hash,published_at FROM app.tool_versions ORDER BY id')).rows;
 await db.migrator.query('SELECT care_private.seed_tools()');await db.migrator.query('SELECT care_private.seed_tools()');
 expect((await db.migrator.query('SELECT id,content_hash,published_at FROM app.tool_versions ORDER BY id')).rows).toEqual(before);
 // Twenty catalog tools have two immutable published versions each (1.0 and 1.1).
 expect((await db.migrator.query('SELECT id FROM app.tools')).rowCount).toBe(20);
 expect((await db.migrator.query("SELECT id FROM app.tool_versions WHERE version='1.0'")).rowCount).toBe(20);
 expect((await db.migrator.query("SELECT id FROM app.tool_versions WHERE version='1.1'")).rowCount).toBe(20);
 expect(before).toHaveLength(40);
 await expect(db.runtime.query('SELECT care_private.seed_tools()')).rejects.toMatchObject({code:'42501'});
});
it('requires standalone TCC context and prevents forged source, scale, step and duplicate start',async()=>{
 const f=await fixture(),a=await assigned(f,'TCC-001'),other=await user('PATIENT');
 const r=await care.records.create(other.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,occurredAt:'2021-01-01T00:00:00Z'});
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:a.d.id,assignmentId:a.assignmentId,sourceEmotionalRecordId:r.id})).statusCode).toBe(404);
 const payload={toolVersionId:a.d.id,assignmentId:a.assignmentId},key=v7();const response=await req(f.patient,'POST','/api/v1/tool-sessions',payload,key),id=response.json().id as string;
 expect(response.statusCode,response.body).toBe(201);expect((await req(f.patient,'POST','/api/v1/tool-sessions',payload,key)).json().id).toBe(id);
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',payload)).statusCode).toBe(409);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:0})).statusCode).toBe(400);
 expect((await saveValues(f.patient,{id,d:a.d},{'02':101})).statusCode).toBe(400);
 expect((await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:0,answers:[{stepId:v7(),value:'forged'}]})).statusCode).toBe(400);
 const values={'00B':'Context','00C':'01996c00-0000-7000-8000-000000000001','00D':3,'01':'Thought','02':80,'06':'Perspective','07':70,'08':4};
 expect((await saveValues(f.patient,{id,d:a.d},values)).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:1})).statusCode).toBe(200);
});
it('checks plan in the backend and keeps self-guided content invisible to the psychologist',async()=>{
 const f=await fixture();await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ESSENTIAL') WHERE psychologist_id=$1",[f.psych.id]);
 expect((await req(f.psych,'GET','/api/v1/therapeutic-tools')).statusCode).toBe(403);
 expect((await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:version})).statusCode).toBe(403);
 const catalog=await req(f.patient,'GET','/api/v1/tools/self-guided');expect(catalog.json()).toHaveLength(5);
 const d=await definition('SG-001'),r=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id});expect(r.statusCode,r.body).toBe(201);
 expect((await req(f.psych,'GET','/api/v1/tool-sessions/'+r.json().id)).statusCode).toBe(404);
 expect((await saveValues(f.patient,{id:r.json().id,d},{'01':'5-minutos'})).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${r.json().id}/complete`,{revision:1})).statusCode).toBe(200);
});
it('keeps source-context authorization independent and immediately applies history-consent revocation',async()=>{
 const f=await fixture();await db.admin.query("UPDATE app.psychologist_patient_relationships SET started_at='2022-01-01',history_access_from='2022-01-01' WHERE id=$1",[f.relationship]);
 const a=await assigned(f,'TCC-001'),r=await care.records.create(f.patient.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,context:'OLD PRIVATE SOURCE',occurredAt:'2021-01-01T00:00:00Z'});
 const s=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:a.d.id,assignmentId:a.assignmentId,sourceEmotionalRecordId:r.id}),id=s.json().id;
 expect(s.statusCode,s.body).toBe(201);
 expect((await req(f.psych,'GET','/api/v1/tool-sessions/'+id)).json().sourceContext).toEqual({status:'UNAVAILABLE'});
 await care.relationships.setConsent(f.patient.identity,f.relationship,'ALL_HISTORY');
 expect((await req(f.psych,'GET','/api/v1/tool-sessions/'+id)).json().sourceContext.context).toBe('OLD PRIVATE SOURCE');
 await care.relationships.setConsent(f.patient.identity,f.relationship,'NONE');
 expect((await req(f.psych,'GET','/api/v1/tool-sessions/'+id)).json().sourceContext).toEqual({status:'UNAVAILABLE'});
});
it('preserves mode labels after assignment changes and rejects global modes',async()=>{
 const f=await fixture(),s=await started(f,'TE-001',{modes:[{id:'mode-a',label:'Original label'}]});
 expect((await req(f.psych,'PATCH','/api/v1/tool-assignments/'+s.assignmentId,{configuration:{modes:[{id:'mode-a',label:'New label'}]}})).statusCode).toBe(200);
 expect((await req(f.patient,'GET','/api/v1/tool-sessions/'+s.id)).json().configuration.modes).toEqual([{id:'mode-a',label:'Original label'}]);
 expect((await saveValues(f.patient,s,{'04':['global-mode']})).statusCode).toBe(400);
 expect((await saveValues(f.patient,s,{'04':['mode-a']})).statusCode).toBe(200);
});
it('closes assigned therapeutic tools after completion, keeps immutable history and blocks repeated starts',async()=>{
 const f=await fixture(),s=await started(f,'TE-003');
 expect((await saveValues(f.patient,s,{C01:'When',C04:'Original message',C06:true})).statusCode).toBe(200);
 const complete=await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:1});
 expect(complete.statusCode,complete.body).toBe(200);
 expect(complete.json().status).toBe('COMPLETED');
 expect((await req(f.patient,'GET','/api/v1/tool-sessions/'+s.id)).json().status).toBe('COMPLETED');
 const assignments=(await req(f.patient,'GET','/api/v1/me/tool-assignments')).json();
 expect(assignments.find((a:{id:string})=>a.id===s.assignmentId)).toMatchObject({status:'COMPLETED',allowReuse:false});
 const first=(await req(f.patient,'GET','/api/v1/me/tool-artifacts')).json()[0];
 expect(first.version).toBe(1);
 // Nova versão ou uso do cartão precisariam de nova indicação, jamais da já concluída.
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:s.d.id,assignmentId:s.assignmentId,artifactVersionId:first.versionId})).statusCode).not.toBe(201);
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:s.d.id,assignmentId:s.assignmentId,replaceArtifactId:first.id})).statusCode).not.toBe(201);
 expect((await req(f.patient,'PATCH','/api/v1/tool-sessions/'+s.id,{revision:2,answers:[]})).statusCode).toBe(409);
 expect((await req(f.patient,'GET','/api/v1/tool-sessions/'+s.id)).json().answers.find((a:{key:string})=>a.key==='C04').value).toBe('Original message');
 const historic=(await req(f.patient,'GET','/api/v1/me/tool-sessions')).json();
 expect(historic.find((r:{id:string})=>r.id===s.id).status).toBe('COMPLETED');
});

it('ignores clients requesting reuse and starts self-guided activities as separate sessions',async()=>{
 const f=await fixture();
 const s=await started(f,'ACT-001');
 // O gatilho força uso único mesmo quando um cliente antigo tenta ativar reuso.
 await withIdentity(db.runtime,f.psych.identity,c=>c.query('UPDATE app.patient_tool_assignments SET allow_reuse=true WHERE id=$1',[s.assignmentId]));
 const savedAssignment=(await db.admin.query('SELECT allow_reuse FROM app.patient_tool_assignments WHERE id=$1',[s.assignmentId])).rows[0];
 expect(savedAssignment.allow_reuse).toBe(false);
 expect((await saveValues(f.patient,s,{'01':'Thought','02':7,'07':5})).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:1})).statusCode).toBe(200);
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:s.d.id,assignmentId:s.assignmentId})).statusCode).not.toBe(201);
 const d=await definition('SG-001');
 const a=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id});
 const b=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id});
 expect(a.statusCode).toBe(201);expect(b.statusCode).toBe(201);
 expect(a.json().id).not.toBe(b.json().id);
});

it('denies ADMIN and unlinked professionals, and prevents runtime SQL from bypassing closed sessions',async()=>{
 const f=await fixture(),s=await started(f,'ACT-001'),other=await user('PSYCHOLOGIST');
 expect((await req(other,'GET','/api/v1/tool-sessions/'+s.id)).statusCode).toBe(404);
 await expect(tools.get({userId:v7(),role:'ADMIN'},s.id)).rejects.toMatchObject({statusCode:403});
 const count=await withIdentity(db.runtime,{userId:v7(),role:'ADMIN'},c=>c.query('SELECT count(*)::int AS n FROM app.tool_answers'));
 expect(count.rows[0].n).toBe(0);
 expect((await saveValues(f.patient,s,{'01':'Thought','02':7,'07':5})).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:1})).statusCode).toBe(200);
 const update=await withIdentity(db.runtime,f.patient.identity,c=>c.query("UPDATE app.tool_answers SET value_encrypted='{}' WHERE session_id=$1",[s.id]));expect(update.rowCount).toBe(0);
 const keys=await db.admin.query('SELECT metadata_safe FROM app.audit_logs WHERE resource_id=$1',[s.id]);
 expect(keys.rows.every(r=>Object.keys(r.metadata_safe).sort().join(',')==='timestamp,tool_code,tool_version')).toBe(true);
});

it('executes all 20 official versioned tools through the API with valid minimal responses',async()=>{
 const f=await fixture(),codes=(await db.migrator.query('SELECT code FROM app.tools ORDER BY code')).rows.map(r=>r.code as string);
 for(const code of codes){
  const d=await definition(code),config:Record<string,unknown>={};
  if(d.value.rules.requiresGuidance)config.priorGuidanceConfirmed=true;
  if(code==='TE-001')config.modes=[{id:'mode',label:'Configured label'}];
  const c=validateAssignment(d.value,config,new Set()),a=code.startsWith('SG-')?undefined:await assigned(f,code,config);
  const begin=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id,...(a?{assignmentId:a.assignmentId}:{})});expect(begin.statusCode,code+begin.body).toBe(201);
  const id=begin.json().id as string,input=minimumAnswers(d.value,c);
  const save=await req(f.patient,'PATCH','/api/v1/tool-sessions/'+id,{revision:0,phase:input.phase,answers:Object.entries(input.answers).map(([k,value])=>({stepId:d.value.steps.find(s=>s.key===k)!.id,value}))});expect(save.statusCode,code+save.body).toBe(200);
  const end=await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:1});expect(end.statusCode,code+end.body).toBe(200);
  expect(end.json().status).toBe('COMPLETED');
 }
},60000);
it('serializes concurrent autosave and feedback retries without losing encrypted content',async()=>{
 const f=await fixture(),s=await started(f,'ACT-001');
 const results=await Promise.all([saveValues(f.patient,s,{'01':'First','02':6,'07':3}),saveValues(f.patient,s,{'01':'Second','02':6,'07':3})]);expect(results.map(r=>r.statusCode).sort()).toEqual([200,409]);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:1})).statusCode).toBe(200);
 const feedback=await Promise.all(['First feedback','Second feedback'].map(comment=>req(f.patient,'PUT',`/api/v1/tool-sessions/${s.id}/feedback`,{rating:'EASY',comment})));expect(feedback.every(r=>r.statusCode===200)).toBe(true);expect(feedback[0]!.json().id).toBe(feedback[1]!.json().id);
 const stored=(await db.admin.query('SELECT id,comment_encrypted FROM app.tool_feedback WHERE session_id=$1',[s.id])).rows[0];
 expect(['First feedback','Second feedback']).toContain(await crypto.decrypt(stored.comment_encrypted,{resource:'tool-feedback',patientId:f.patient.id,id:stored.id}));
 expect((await req(f.patient,'PUT',`/api/v1/tool-sessions/${s.id}/feedback`,{rating:'USEFUL'})).statusCode).toBe(400);
});
it('enforces the eight-active-artifact limit in PostgreSQL',async()=>{
 const f=await fixture(),tool=(await db.migrator.query("SELECT id FROM app.tools WHERE code='TE-003'")).rows[0].id;
 for(let n=0;n<8;n++)await withIdentity(db.runtime,f.patient.identity,c=>c.query('INSERT INTO app.tool_artifacts(id,patient_id,tool_id) VALUES($1,$2,$3)',[v7(),f.patient.id,tool]));
 await expect(withIdentity(db.runtime,f.patient.identity,c=>c.query('INSERT INTO app.tool_artifacts(id,patient_id,tool_id) VALUES($1,$2,$3)',[v7(),f.patient.id,tool]))).rejects.toMatchObject({code:'23514'});
});

it('locks the professional before the assignment during editing',async()=>{
 const f=await fixture(),a=await assigned(f,'TCC-001'),blocker=await db.admin.connect(),probe=await db.admin.connect();
 let pending:ReturnType<typeof req>|undefined;
 try {
  await blocker.query('BEGIN');await blocker.query('SELECT id FROM app.users WHERE id=$1 FOR UPDATE',[f.psych.id]);
  const pid=(await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  pending=req(f.psych,'PATCH','/api/v1/tool-assignments/'+a.assignmentId,{customInstruction:'Edited'});
  void pending.then(()=>{});
  let blocked=false;
  for(let n=0;n<100;n++){
   blocked=(await probe.query('SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS waiting',[pid])).rows[0].waiting;
   if(blocked)break;await delay(10);
  }
  expect(blocked).toBe(true);
  await probe.query('BEGIN');
  // An editor waiting for the professional must not already hold the assignment.
  await expect(probe.query('SELECT id FROM app.patient_tool_assignments WHERE id=$1 FOR UPDATE NOWAIT',[a.assignmentId])).resolves.toMatchObject({rowCount:1});
 } finally {
  await probe.query('ROLLBACK');await blocker.query('ROLLBACK');probe.release();blocker.release();
 }
 const result=await pending!;expect(result.statusCode,result.body).toBe(200);
});

it.each(['__proto__','constructor','toString'])('rejects missing marker descriptors using %s through the API',async id=>{
 const f=await fixture(),s=await started(f,'GES-002');
 const saved=await saveValues(f.patient,s,{'01':[{id,bodyRegionId:'cabeca',view:'front'}],'02':{}});expect(saved.statusCode,saved.body).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:1})).statusCode).toBe(400);
 const valid=await saveValues(f.patient,s,{'02':{[id]:['tensao']}},1);
 if(id==='__proto__'){
  // Fastify additionally rejects __proto__ keys in incoming JSON. Keep that protection.
  expect(valid.statusCode).toBe(400);
  expect((await saveValues(f.patient,s,{'01':[{id:'safe-marker',bodyRegionId:'cabeca',view:'front'}],'02':{'safe-marker':['tensao']}},1)).statusCode).toBe(200);
 }else expect(valid.statusCode,valid.body).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${s.id}/complete`,{revision:2})).statusCode).toBe(200);
});

it('preserves a v1 source-linked execution after v2 is published and v1 archived',async()=>{
 const f=await fixture(),a=await assigned(f,'TCC-001');
 const source=await care.records.create(f.patient.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,context:'Original context',occurredAt:'2021-01-01T00:00:00Z'});
 const created=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:a.d.id,assignmentId:a.assignmentId,sourceEmotionalRecordId:source.id});expect(created.statusCode,created.body).toBe(201);
 const id=created.json().id as string;const values={'01':'Thought','02':80,'06':'Perspective','07':70,'08':4};
 expect((await saveValues(f.patient,{id,d:a.d},values)).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:1})).statusCode).toBe(200);
 const before=(await req(f.patient,'GET','/api/v1/tool-sessions/'+id)).json();
 const v2=v7(),next=structuredClone(a.d.value);next.version='2.0';next.steps=next.steps.map(s=>({...s,id:v7()}));
 const toolId=(await db.migrator.query('SELECT tool_id FROM app.tool_versions WHERE id=$1',[a.d.id])).rows[0].tool_id;
 await db.migrator.query("INSERT INTO app.tool_versions(id,tool_id,version,definition,content_hash) VALUES($1,$2,'2.0',$3,'test-v2')",[v2,toolId,next]);
 for(const s of next.steps)await db.migrator.query('INSERT INTO app.tool_steps(id,tool_version_id,key,type,title,description,required,display_order,config,condition) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[s.id,v2,s.key,s.type,s.title,s.description,s.required,s.order,s.config,s.condition]);
 await db.migrator.query("UPDATE app.tool_versions SET status='PUBLISHED',published_at=now() WHERE id=$1",[v2]);
 await db.migrator.query("UPDATE app.tool_versions SET status='ARCHIVED' WHERE id=$1",[a.d.id]);
 expect((await req(f.patient,'GET','/api/v1/tool-sessions/'+id)).json()).toEqual(before);
 expect((await req(f.psych,'GET','/api/v1/therapeutic-tools/'+toolId)).json().toolVersionId).toBe(v2);
 expect((await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:a.d.id,assignmentId:a.assignmentId})).statusCode).toBe(404);
});



it('executes all twenty revision 1.1 contracts without changing version 1.0',async()=>{
 const f=await fixture(),before=(await db.migrator.query("SELECT id,definition,content_hash FROM app.tool_versions WHERE version='1.0' ORDER BY id")).rows;
 const versions=(await db.migrator.query("SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE v.version='1.1' ORDER BY t.code")).rows;
 expect(versions).toHaveLength(20);
 for(const row of versions){
  const d=definitionSchema.parse(row.definition),config:Record<string,unknown>={};
  if(d.rules.requiresGuidance)config.priorGuidanceConfirmed=true;
  if(d.rules.requiresContentReview)config.contentReviewConfirmed=true;
  if(d.code==='TE-001')config.modes=[{id:'mode',label:'Configured state'}];
  const c=validateAssignment(d,config,new Set()),a=d.category==='SELF_GUIDED'?null:await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:row.id,configuration:config,customInstruction:'Reviewed instruction'});
  if(a)expect(a.statusCode,d.code+a.body).toBe(201);
  const start=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:row.id,...(a?{assignmentId:a.json().id}:{})});expect(start.statusCode,d.code+start.body).toBe(201);
  const input=minimumAnswers(d,c),id=start.json().id as string;
  const saved=await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:0,phase:input.phase,draftAnswers:{},answers:Object.entries(input.answers).map(([key,value])=>({stepId:d.steps.find(s=>s.key===key)!.id,value}))});expect(saved.statusCode,d.code+saved.body).toBe(200);
  const end=await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:1});expect(end.statusCode,d.code+end.body).toBe(200);
 }
 expect((await db.migrator.query("SELECT id,definition,content_hash FROM app.tool_versions WHERE version='1.0' ORDER BY id")).rows).toEqual(before);
},60000);

it('recovers encrypted incomplete drafts, isolates them and refuses premature completion',async()=>{
 const f=await fixture(),outsider=await user('PATIENT'),d=(await db.migrator.query("SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE t.code='GES-002' AND v.version='1.1'")).rows[0],definition=definitionSchema.parse(d.definition);
 const a=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:d.id});expect(a.statusCode,a.body).toBe(201);
 const s=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id,assignmentId:a.json().id}),id=s.json().id as string;
 const draft={'01':[{id:'mark',view:'front'}]};
 const saved=await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:0,answers:[],draftAnswers:draft});expect(saved.statusCode,saved.body).toBe(200);
 expect((await req(f.patient,'GET',`/api/v1/tool-sessions/${id}`)).json().draftAnswers).toEqual(draft);
 expect((await req(outsider,'GET',`/api/v1/tool-sessions/${id}`)).statusCode).toBe(404);
 const stored=(await db.admin.query('SELECT draft_encrypted FROM app.tool_sessions WHERE id=$1',[id])).rows[0].draft_encrypted;
 expect(JSON.stringify(stored)).not.toContain('mark');expect(JSON.parse(await crypto.decrypt(stored,{resource:'tool-session',patientId:f.patient.id,id:id+':draft'}))).toEqual(draft);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:1})).json().code).toBe('TOOL_DRAFT_INCOMPLETE');
 const fixed=await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:1,draftAnswers:{},answers:[{stepId:definition.steps.find(s=>s.key==='01')!.id,value:[{id:'mark',view:'front',bodyRegionId:'cabeca'}]},{stepId:definition.steps.find(s=>s.key==='02')!.id,value:{mark:['calor']}}]});expect(fixed.statusCode,fixed.body).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${id}/complete`,{revision:2})).statusCode).toBe(200);
});

it('exposes creator card content and locks the saved plan during revision',async()=>{
 const f=await fixture(),d=(await db.migrator.query("SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE t.code='TCC-002' AND v.version='1.1'")).rows[0],definition=definitionSchema.parse(d.definition);
 const a=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:d.id});
 const s=await req(f.patient,'POST','/api/v1/tool-sessions',{toolVersionId:d.id,assignmentId:a.json().id}),id=s.json().id as string;
 const plan={'01':'movimento-ambiente','02':'Caminhar cinco minutos','03':'ate-5-min'};
 const saved=await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:0,answers:Object.entries(plan).map(([key,value])=>({stepId:definition.steps.find(s=>s.key===key)!.id,value})),phase:'REVIEW'});expect(saved.statusCode,saved.body).toBe(200);
 expect((await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:1,answers:[{stepId:definition.steps.find(s=>s.key==='02')!.id,value:'Silent overwrite'}]})).json().code).toBe('TOOL_PLAN_READ_ONLY');
 expect((await req(f.patient,'PATCH',`/api/v1/tool-sessions/${id}`,{revision:1,phase:'PLAN',answers:[{stepId:definition.steps.find(s=>s.key==='02')!.id,value:'Explicit adjustment'}]})).statusCode).toBe(200);
 const card=await started(f,'TE-003');expect((await saveValues(f.patient,card,{C01:'Quando precisar',C04:'Mensagem preservada',C06:true})).statusCode).toBe(200);
 expect((await req(f.patient,'POST',`/api/v1/tool-sessions/${card.id}/complete`,{revision:1})).statusCode).toBe(200);
 expect((await req(f.patient,'GET','/api/v1/me/tool-artifacts')).json()[0].session.artifactContent).toMatchObject({C04:'Mensagem preservada'});
});
