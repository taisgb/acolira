import {beforeAll,afterAll,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {assertDatabaseSecurity} from '../../src/infrastructure/database/security.js';
import {v7} from 'uuid';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import {getTableColumns,getTableName} from 'drizzle-orm';
import * as tables from '../../src/infrastructure/database/tool-schema.js';
let db:Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async()=>{db=await createTestDatabase();});
afterAll(async()=>{await db?.close();});
it('maps every new SQL table and column in the transaction-scoped Drizzle schema',async()=>{
 expect(Object.keys(tables)).toHaveLength(17);
 for(const table of Object.values(tables)){
  const expected=(await db.admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name=$1 ORDER BY column_name",[getTableName(table)])).rows.map(r=>r.column_name);
  expect(Object.values(getTableColumns(table)).map(c=>c.name).sort()).toEqual(expected);
 }
});
it('adds the tool domain with forced RLS and reviewed runtime grants',async()=>{
 await expect(assertDatabaseSecurity(db.runtime)).resolves.toBeUndefined();
 const expected=['tools','tool_versions','tool_steps','tool_sessions','tool_answers','patient_tool_assignments','tool_artifact_versions'];
 for(const name of expected){
  const row=(await db.admin.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid=to_regclass($1)",['app.'+name])).rows[0];
  expect(row).toEqual({relrowsecurity:true,relforcerowsecurity:true});
 }
 const fk=(await db.admin.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='app.tool_answers'::regclass AND contype='f'")).rows.map(r=>r.definition);
 expect(fk).toContain('FOREIGN KEY (session_id, tool_version_id) REFERENCES app.tool_sessions(id, tool_version_id)');
 expect(fk).toContain('FOREIGN KEY (step_id, tool_version_id) REFERENCES app.tool_steps(id, tool_version_id)');
});
it.each(['TRIAL','ESSENTIAL','PROFESSIONAL','ADVANCED'])('uses central entitlements and closed-beta access for %s',async code=>{
 const psych=v7(),patient=v7();
 await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PSYCHOLOGIST','Test',now()),($3,$4,'PATIENT','Test',now())",[psych,psych+'@example.com',patient,patient+'@example.com']);
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2),status=CASE WHEN $2='TRIAL' THEN 'TRIALING' ELSE 'ACTIVE' END,billing_cycle=CASE WHEN $2='TRIAL' THEN NULL ELSE 'MONTHLY' END,amount=CASE WHEN $2='TRIAL' THEN 0 ELSE 4990 END,current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych,code]);
 await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[v7(),psych,patient]);
 const identity={userId:patient,role:'PATIENT' as const};
 const flags=()=>withIdentity(db.runtime,identity,c=>c.query("SELECT app.tool_patient_feature($1,'SELF_GUIDED_TOOLS') AS self,app.tool_patient_feature($1,'THERAPEUTIC_LIBRARY') AS therapy",[patient]));
 expect((await flags()).rows[0]).toEqual({self:true,therapy:false});
 await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[psych]);
 expect((await flags()).rows[0]).toEqual({self:true,therapy:['PROFESSIONAL','ADVANCED'].includes(code)});
 await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now() WHERE patient_id=$1",[patient]);
 expect((await flags()).rows[0]).toEqual({self:false,therapy:false});
 expect((await withIdentity(db.runtime,{userId:v7(),role:'ADMIN'},c=>c.query('SELECT count(*)::int AS n FROM app.tool_sessions'))).rows[0].n).toBe(0);
});
it('keeps published versions and steps immutable while a new version is published',async()=>{
 const tool=v7(),v1=v7(),v2=v7(),s1=v7();
 await db.migrator.query("INSERT INTO app.tools(id,code,slug,name,category,usage_level,owner_type,status,estimated_duration) VALUES($1,'TCC-900','version-test','Test','THERAPEUTIC','CLINICIAN_ASSIGNED','PLATFORM','PUBLISHED','1 min')",[tool]);
 for(const [id,version,stepId] of [[v1,'1.0',s1],[v2,'2.0',v7()]]){
  await db.migrator.query("INSERT INTO app.tool_versions(id,tool_id,version,definition,content_hash) VALUES($1,$2,$3,$4,'fixture')",[id,tool,version,{category:'THERAPEUTIC',name:'Version '+version}]);
  await db.migrator.query("INSERT INTO app.tool_steps(id,tool_version_id,key,type,title,description,required,display_order,config) VALUES($1,$2,'01','long_text',$3,'',true,0,'{}')",[stepId,id,'Version '+version]);
  await db.migrator.query("UPDATE app.tool_versions SET status='PUBLISHED',published_at=now() WHERE id=$1",[id]);
 }
 await expect(db.migrator.query("UPDATE app.tool_versions SET definition='{}' WHERE id=$1",[v1])).rejects.toMatchObject({code:'23514'});
 await expect(db.migrator.query("UPDATE app.tool_steps SET title='Changed' WHERE id=$1",[s1])).rejects.toMatchObject({code:'23514'});
 await expect(db.migrator.query('DELETE FROM app.tool_steps WHERE id=$1',[s1])).rejects.toMatchObject({code:'23514'});
 expect((await db.migrator.query('SELECT title FROM app.tool_steps WHERE id=$1',[s1])).rows[0].title).toBe('Version 1.0');
});
