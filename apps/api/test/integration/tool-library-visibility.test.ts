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
import {definitionSchema} from '../../src/modules/tools/definition.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test')),password=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:ReturnType<typeof createCareServices>,tools:ToolService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;identity:Identity;token:string};
beforeAll(async()=>{
 db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});tools=new ToolService(new ToolRepository(db.runtime),crypto,care.entitlements);
});
beforeEach(async()=>{app=await buildApp(config,{auth,care,tools,checkDatabase:async()=>{}});});afterEach(async()=>{await app.close();});afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'):Promise<User>{const email=v7()+'@example.com';await auth.register({email,password,role,displayName:'Test'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);return {id:verified.identity.userId,identity:verified.identity,token:pair.accessToken};}
async function fixture(){const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT'),relationship=v7();await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych.id]);await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[psych.id]);await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-01','2020-01-01')",[relationship,psych.id,patient.id]);return {psych,patient,relationship};}
const req=(actor:User,method:'GET'|'POST'|'PATCH'|'PUT',url:string,payload?:object,key=v7())=>app.inject({method,url,headers:{authorization:'Bearer '+actor.token,'idempotency-key':key},...(payload?{payload}:{})});

async function definition(code:string){const r=(await db.migrator.query('SELECT v.id,v.definition FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE t.code=$1 AND v.version=\'1.0\'',[code])).rows[0];return {id:r.id as string,value:definitionSchema.parse(r.definition)};}
async function assigned(f:Awaited<ReturnType<typeof fixture>>,code:string,configuration:Record<string,unknown>={}){
 const d=await definition(code),r=await req(f.psych,'POST',`/api/v1/psychologist/patients/${f.patient.id}/tool-assignments`,{toolVersionId:d.id,configuration,customInstruction:'Instructions'});
 expect(r.statusCode,r.body).toBe(201);return {d,assignmentId:r.json().id as string};
}

for(const hiddenStatus of ['CANCELLED','EXPIRED','FUTURE','ARCHIVED'] as const) it('lists authorized assignments when another version is '+hiddenStatus,async()=>{
 const f=await fixture(),other=await fixture();
 const visible=await assigned(f,'TCC-001');
 const hidden=await assigned(f,'TE-003');
 if(hiddenStatus==='ARCHIVED')await db.migrator.query("UPDATE app.tool_versions SET status='ARCHIVED' WHERE id=$1",[hidden.d.id]);
 else if(hiddenStatus==='FUTURE'){const r=await req(f.psych,'PATCH','/api/v1/tool-assignments/'+hidden.assignmentId,{availableFrom:new Date(Date.now()+86400000).toISOString()});expect(r.statusCode,r.body).toBe(200);}
 else if(hiddenStatus==='EXPIRED'){const r=await req(f.psych,'PATCH','/api/v1/tool-assignments/'+hidden.assignmentId,{availableFrom:new Date(Date.now()-172800000).toISOString(),availableUntil:new Date(Date.now()-86400000).toISOString()});expect(r.statusCode,r.body).toBe(200);}
 else await req(f.psych,'PATCH','/api/v1/tool-assignments/'+hidden.assignmentId,{status:'CANCELLED'});
 {
  await withIdentity(db.runtime,f.patient.identity,async c=>{expect((await c.query('SELECT id FROM app.tool_versions WHERE id=$1',[hidden.d.id])).rowCount).toBe(0);});
  const response=await req(f.patient,'GET','/api/v1/me/tool-assignments?limit=1&offset=0');
  expect(response.statusCode,response.body).toBe(200);
  expect(response.json().map((a:{id:string})=>a.id)).toEqual([visible.assignmentId]);
  const unrelated=await req(other.patient,'GET','/api/v1/me/tool-assignments');
  expect(unrelated.statusCode).toBe(200);expect(unrelated.json()).toEqual([]);
  expect((await req(other.psych,'GET','/api/v1/psychologist/patients/'+f.patient.id+'/tool-assignments')).statusCode).toBe(404);
  expect((await req(f.patient,'GET','/api/v1/tools/self-guided')).statusCode).toBe(200);
  expect((await db.admin.query('SELECT id FROM app.patient_tool_assignments WHERE id=$1',[hidden.assignmentId])).rowCount).toBe(1);
 }
});
