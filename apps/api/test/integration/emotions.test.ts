

import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect } from 'vitest';
import expected from '../fixtures/official-emotions.json' with { type:'json' };
import previous from '../../catalog/emotions-v0.43.json' with { type:'json' };
import baseline from '../../catalog/emotions-v0.23.json' with { type:'json' };
import additions from '../../catalog/emotions-v0.43-additions.json' with { type:'json' };
import { assertDatabaseSecurity, assertDatabaseSecurityInvariants } from '../../src/infrastructure/database/security.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { migrationDirectory, rollbackThroughMigration } from './helpers/database.js';
import { createTestDatabase } from './helpers/database.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { totp } from '../../src/modules/admin/totp.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,app:Awaited<ReturnType<typeof buildApp>>;
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'){const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password),identity=(await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;return {identity,token:pair.accessToken};}
type User=Awaited<ReturnType<typeof user>>;
const headers=(u:User)=>({authorization:`Bearer ${u.token}`});
const catalog=(u:User,tag?:string)=>app.inject({url:'/api/v1/emotions',headers:{...headers(u),...(tag?{'if-none-match':tag}:{})}});
const joy=expected.find(e=>e.code==='JOY')!,anxiety=expected.find(e=>e.code==='ANXIETY')!,worry=anxiety.variants.find(v=>v.code==='WORRY')!;
const create=(u:User,extra:object={})=>app.inject({method:'POST',url:'/api/v1/emotional-records',headers:headers(u),payload:{emotionId:anxiety.id,intensity:3,occurredAt:new Date().toISOString(),contextTags:['WORK'],...extra}});
const patch=async(u:User,id:string,payload:object)=>{const current=await app.inject({url:`/api/v1/emotional-records/${id}`,headers:headers(u)});return app.inject({method:'PATCH',url:`/api/v1/emotional-records/${id}`,headers:headers(u),payload:{expectedVersion:current.statusCode===200?current.json().version:1,...payload}});};
describe.sequential('official emotional taxonomy and record integrity',()=>{
 it.each(['PATIENT','PSYCHOLOGIST'] as const)('serves the exact 12 emotions and 84 neutral variations to %s, ordered by configured position',async role=>{
  const u=await user(role),r=await catalog(u);expect(r.statusCode,r.body).toBe(200);
  expect(r.json()).toEqual(expected.map(e=>({id:e.id,code:e.code,name:e.name,valence:e.valence,displayOrder:e.order,variants:e.variants.map(v=>({id:v.id,code:v.code,name:v.name,displayOrder:v.order}))})));
  expect(r.json().filter((e:{valence:string})=>e.valence==='POSITIVE')).toHaveLength(4);expect(r.json().filter((e:{valence:string})=>e.valence==='NEGATIVE')).toHaveLength(8);
  expect(r.json().flatMap((e:{variants:unknown[]})=>e.variants)).toHaveLength(84);
  const names=expected.flatMap(e=>[e.name,...e.variants.map(v=>v.name)]).map(s=>s.toLowerCase());
  for(const forbidden of ['cansaço','sono','fome','dor','enjoo','fraqueza','disposição física','preocupada','nervosa','tensa','irritada','insegura','animada'])expect(names).not.toContain(forbidden);
  expect(r.body).not.toMatch(/svg|icon|color|animation/);
 });
 it('seeds repeatedly without duplicates or timestamp changes and preserves deliberate deactivation',async()=>{
  const u=await user(),before=await catalog(u),times=(await db.admin.query('SELECT id,updated_at FROM app.emotion_variants ORDER BY id')).rows;
  for(let i=0;i<3;i++)await db.migrator.query('SELECT care_private.seed_emotions()');
  expect((await catalog(u)).body).toBe(before.body);expect((await db.admin.query('SELECT id,updated_at FROM app.emotion_variants ORDER BY id')).rows).toEqual(times);
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.emotion_variants WHERE is_active')).rows[0].n).toBe(84);
  try {await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[worry.id]);await db.migrator.query('SELECT care_private.seed_emotions()');expect((await db.admin.query('SELECT is_active FROM app.emotion_variants WHERE id=$1',[worry.id])).rows[0].is_active).toBe(false);}
  finally {await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[worry.id]);}
 });
 it('filters inactive parents and variants and honors explicit display order',async()=>{
  const u=await user();try {
   await db.admin.query('UPDATE app.emotions SET is_active=false WHERE id=$1',[joy.id]);await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[worry.id]);await db.admin.query('UPDATE app.emotions SET display_order=0 WHERE id=$1',[anxiety.id]);await db.admin.query('UPDATE app.emotion_variants SET display_order=1 WHERE id=$1',[anxiety.variants[5]!.id]);
   const data=(await catalog(u)).json();expect(data).toHaveLength(11);expect(data[0].code).toBe('ANXIETY');expect(data[0].variants[0].code).toBe('APPREHENSION');expect(data.flatMap((e:{variants:{id:string}[]})=>e.variants.map(v=>v.id))).not.toContain(worry.id);
  } finally {await db.admin.query('UPDATE app.emotions SET is_active=true WHERE id=$1',[joy.id]);await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[worry.id]);await db.migrator.query('SELECT care_private.seed_emotions()');}
 });
 it('revalidates private HTTP cache, changes ETag on catalog change and authenticates before 304',async()=>{
  const u=await user(),first=await catalog(u),tag=first.headers.etag as string;expect(tag).toMatch(/^W\/"[a-f0-9]{64}"$/);expect(first.headers['cache-control']).toBe('private, no-cache');expect(first.headers.vary).toContain('Authorization');
  const cached=await catalog(u,tag);expect(cached.statusCode).toBe(304);expect(cached.body).toBe('');
  try {await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[worry.id]);const fresh=await catalog(u,tag);expect(fresh.statusCode).toBe(200);expect(fresh.headers.etag).not.toBe(tag);}
  finally {await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[worry.id]);}
  expect((await app.inject({url:'/api/v1/emotions',headers:{'if-none-match':tag}})).statusCode).toBe(401);
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[u.identity.userId]);expect((await catalog(u,tag)).statusCode).toBe(401);
 });
 it('denies ADMIN with valid MFA, anonymous catalog access and runtime catalog writes',async()=>{
  const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex'),provisioned=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Admin'});
  const secret=new URL(provisioned.otpauthUri).searchParams.get('secret')!,login=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email,password,code:totp(secret,Math.floor(Date.now()/30000))}});expect(login.statusCode,login.body).toBe(200);
  expect((await app.inject({url:'/api/v1/emotions',headers:{authorization:`Bearer ${login.json().accessToken}`,'if-none-match':'*'}})).statusCode).toBe(403);
  const u=await user();for(const table of ['emotions','emotion_variants']){
   await expect(withIdentity(db.runtime,u.identity,c=>c.query(`UPDATE app.${table} SET is_active=false`))).rejects.toMatchObject({code:'42501'});
   expect((await db.runtime.query(`SELECT id FROM app.${table}`)).rowCount).toBe(0);
  }
  for(const method of ['POST','DELETE'] as const)expect((await app.inject({method,url:method==='POST'?'/api/v1/emotions':`/api/v1/emotions/${anxiety.id}`,headers:headers(u)})).statusCode).toBe(404);
 });
 it.each([1,2,3,4,5])('records intensity %i with a valid optional variation',async intensity=>{
  const u=await user(),r=await create(u,{intensity,emotionVariantId:worry.id});expect(r.statusCode,r.body).toBe(201);expect(r.json()).toMatchObject({emotionId:anxiety.id,emotionVariantId:worry.id,intensity});
  const stored=(await db.admin.query('SELECT emotion_id,emotion_variant_id,intensity FROM app.emotional_records WHERE id=$1',[r.json().id])).rows[0];expect(stored).toEqual({emotion_id:anxiety.id,emotion_variant_id:worry.id,intensity});
 });
 it('allows no variant or explicit null and denies invalid intensity and cross-parent variants',async()=>{
  const u=await user();for(const extra of [{},{emotionVariantId:null}]){const r=await create(u,extra);expect(r.statusCode,r.body).toBe(201);expect(r.json().emotionVariantId).toBeNull();}
  for(const intensity of [0,6,1.5])expect((await create(u,{intensity})).statusCode).toBe(400);
  for(const emotionVariantId of [joy.variants[0]!.id,v7()]){const r=await create(u,{emotionVariantId});expect(r.statusCode).toBe(400);expect(r.json().code).toBe('INVALID_EMOTION_VARIANT');}
 });
 it('blocks inactive options for new records but keeps history and allows independent corrections',async()=>{
  const u=await user(),r=await create(u,{emotionVariantId:worry.id}),id=r.json().id;
  try {
   await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[worry.id]);expect((await create(u,{emotionVariantId:worry.id})).json().code).toBe('INVALID_EMOTION_VARIANT');
   await db.admin.query('UPDATE app.emotions SET is_active=false WHERE id=$1',[anxiety.id]);expect((await create(u)).json().code).toBe('EMOTION_NOT_AVAILABLE');
   const own=await app.inject({url:`/api/v1/emotional-records/${id}`,headers:headers(u)});expect(own.statusCode).toBe(200);expect(own.json().emotionVariantId).toBe(worry.id);expect((await patch(u,id,{intensity:5})).statusCode).toBe(200);
  } finally {await db.admin.query('UPDATE app.emotions SET is_active=true WHERE id=$1',[anxiety.id]);await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[worry.id]);}
 });
 it('validates PATCH relationships, clears an omitted variant on parent change and permits explicit removal',async()=>{
  const u=await user(),other=await user(),id=(await create(u,{emotionVariantId:worry.id})).json().id;
  expect((await patch(u,id,{emotionId:joy.id,emotionVariantId:worry.id})).json().code).toBe('INVALID_EMOTION_VARIANT');
  const changed=await patch(u,id,{emotionId:joy.id});expect(changed.json()).toMatchObject({emotionId:joy.id,emotionVariantId:null});
  expect((await patch(u,id,{emotionVariantId:joy.variants[0]!.id})).json().emotionVariantId).toBe(joy.variants[0]!.id);expect((await patch(u,id,{emotionVariantId:null})).json().emotionVariantId).toBeNull();
  expect((await patch(other,id,{emotionVariantId:worry.id})).statusCode).toBe(404);
 });
 it('rejects invalid combinations and intensity through direct SQL under runtime RLS',async()=>{
  const u=await user();const insert=(emotion:string,variant:string|null,intensity:number)=>withIdentity(db.runtime,u.identity,c=>c.query("INSERT INTO app.emotional_records(id,patient_id,emotion_id,emotion_variant_id,intensity,occurred_at,context_tags,context_analysis_allowed) VALUES($1,$2,$3,$4,$5,now(),ARRAY['OTHER'],true)",[v7(),u.identity.userId,emotion,variant,intensity]));
  await expect(insert(anxiety.id,joy.variants[0]!.id,3)).rejects.toMatchObject({code:'23514',constraint:'record_variant_available'});
  for(const intensity of [0,6])await expect(insert(anxiety.id,null,intensity)).rejects.toMatchObject({code:'23514'});
  try {await db.admin.query('UPDATE app.emotion_variants SET is_active=false WHERE id=$1',[worry.id]);await expect(insert(anxiety.id,worry.id,3)).rejects.toMatchObject({code:'23514'});}
  finally {await db.admin.query('UPDATE app.emotion_variants SET is_active=true WHERE id=$1',[worry.id]);}
 });
 it('preserves historical IDs while retiring superseded catalog entries',async()=>{
  const legacy=(await db.admin.query("SELECT code,is_active FROM app.emotions WHERE code IN ('preocupacao','GRATITUDE','RELIEF','PRIDE') ORDER BY code")).rows;
  expect(legacy).toHaveLength(4);expect(legacy.every(r=>r.is_active===false)).toBe(true);
  expect((await db.admin.query('SELECT id FROM app.emotions WHERE code=$1',['ANXIETY'])).rows[0].id).toBe('01996c00-0000-7000-8000-000000000005');
  expect((await db.admin.query('SELECT id FROM app.emotions WHERE code=$1',['SHAME'])).rows[0].id).toBe('01996c00-0000-7000-8000-000000000009');
  expect((await db.admin.query('SELECT id FROM app.emotions WHERE code=$1',['LONELINESS'])).rows[0].id).toBe('01996c00-0000-7000-8000-000000000010');
  expect((await db.admin.query('SELECT id FROM app.emotions WHERE code=$1',['RELIEF'])).rows[0].id).toBe('01996c00-0000-7000-8000-000000000106');
 });

 it('accepts all ten new options with the correct parent while preserving the 72 original UUIDs',async()=>{
  const u=await user();
  for(const group of baseline){
   const current=previous.find(e=>e.id===group.id)!;
   expect(current.variants.slice(0,6)).toEqual(group.variants);
  }
  for(const variant of additions){
   const r=await create(u,{emotionId:variant.emotion_id,emotionVariantId:variant.id});
   expect(r.statusCode,r.body).toBe(201);
   expect(r.json()).toMatchObject({emotionId:variant.emotion_id,emotionVariantId:variant.id});
  }
 });
 it('rolls back to 72 without deleting referenced UUIDs, and reapplies 84 without duplication',async()=>{
  const patient=await user();
  const v=additions.find(x=>x.name==='Encantamento')!;
  const r=await create(patient,{emotionId:v.emotion_id,emotionVariantId:v.id});
  expect(r.statusCode).toBe(201);
  const removed = await rollbackThroughMigration(db.migrator,'0043_emotion_catalog_expansion.up.sql');
  // assertDatabaseSecurity descreve o schema atual (exige objetos de migrations posteriores): o contrato completo só vale após reaplicar (abaixo).
  // No ponto intermediário valem as invariantes independentes de versão.
  try {
   await assertDatabaseSecurityInvariants(db.runtime);
   expect((await db.admin.query('SELECT count(*)::int AS n FROM app.emotion_variants WHERE is_active')).rows[0].n).toBe(72);
   const archived=(await db.admin.query('SELECT id, name, is_active FROM app.emotion_variants WHERE id=$1',[v.id])).rows[0];
   expect(archived).toMatchObject({id:v.id,name:v.name,is_active:false});
   expect((await app.inject({url:`/api/v1/emotional-records/${r.json().id}`,headers:headers(patient)})).json().emotionVariantId).toBe(v.id);
  } finally {
   await migrate(db.migrator,migrationDirectory,'up',removed);
   await assertDatabaseSecurity(db.runtime);
  }
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.emotion_variants WHERE is_active')).rows[0].n).toBe(84);
  expect((await db.admin.query('SELECT count(*)::int AS n FROM app.emotion_variants WHERE id=$1',[v.id])).rows[0].n).toBe(1);
 });

});


describe.sequential('0046 historical classification and logical rollback',()=>{
 it('keeps old relief records and new affection/calm records intact through rollback/reapply',async()=>{
  const u=await user(),other=await user();
  const relief=previous.find(e=>e.code==='RELIEF')!;
  const calm=expected.find(e=>e.code==='TRANQUILITY')!;
  const affection=expected.find(e=>e.code==='AFFECTION')!;
  const removed = await rollbackThroughMigration(db.migrator,'0046_emotion_affection_reorganization.up.sql');
  try{await assertDatabaseSecurityInvariants(db.runtime);}catch(error){await migrate(db.migrator,migrationDirectory,'up',removed);throw error;}
  const old=await create(u,{emotionId:relief.id,emotionVariantId:relief.variants[0]!.id});
  expect(old.statusCode,old.body).toBe(201);
  await migrate(db.migrator,migrationDirectory,'up',removed);
  const made:string[]=[];
  for(const group of [calm,affection])for(const variant of group.variants){
   const result=await create(u,{emotionId:group.id,emotionVariantId:variant.id});
   expect(result.statusCode,result.body).toBe(201);made.push(result.json().id);
  }
  expect((await create(u,{emotionId:relief.id,emotionVariantId:relief.variants[0]!.id})).statusCode).toBe(400);
  expect((await create(u,{emotionId:calm.id,emotionVariantId:relief.variants[0]!.id})).statusCode).toBe(400);
  const hist=await app.inject({url:'/api/v1/emotions/history',headers:headers(u)});
  expect(hist.statusCode,hist.body).toBe(200);expect(hist.headers['cache-control']).toBe('private, no-store');
  expect(hist.json().find((e:{code:string})=>e.code==='RELIEF')).toMatchObject({id:relief.id,isActive:false,variants:expect.arrayContaining([expect.objectContaining({id:relief.variants[0]!.id,isActive:false})])});
  expect((await app.inject({url:'/api/v1/emotions/history'})).statusCode).toBe(401);
  const psych=await user('PSYCHOLOGIST');expect((await app.inject({url:'/api/v1/emotions/history',headers:headers(psych)})).statusCode).toBe(200);
  const saved=await app.inject({url:'/api/v1/emotional-records/'+old.json().id,headers:headers(u)});
  expect(saved.json()).toMatchObject({emotionId:relief.id,emotionVariantId:relief.variants[0]!.id});
  expect((await patch(u,old.json().id,{emotionId:relief.id,emotionVariantId:relief.variants[0]!.id,intensity:4})).statusCode).toBe(200);
  expect((await app.inject({url:'/api/v1/emotional-records/'+old.json().id,headers:headers(other)})).statusCode).toBe(404);
  await assertDatabaseSecurity(db.runtime);
  const before=(await db.admin.query('SELECT id,emotion_id,emotion_variant_id FROM app.emotional_records ORDER BY id')).rows;
  await rollbackThroughMigration(db.migrator,'0046_emotion_affection_reorganization.up.sql');
  try{
   await assertDatabaseSecurityInvariants(db.runtime);
   expect((await catalog(u)).json().flatMap((e:{variants:unknown[]})=>e.variants)).toHaveLength(82);
   expect((await db.admin.query('SELECT id,emotion_id,emotion_variant_id FROM app.emotional_records ORDER BY id')).rows).toEqual(before);
   for(const id of made)expect((await app.inject({url:'/api/v1/emotional-records/'+id,headers:headers(u)})).statusCode).toBe(200);
   expect((await create(u,{emotionId:affection.id,emotionVariantId:affection.variants[0]!.id})).statusCode).toBe(400);
   expect((await patch(u,made.at(-1)!,{intensity:2})).statusCode).toBe(200);
  }finally{await migrate(db.migrator,migrationDirectory,'up',removed);}
  expect((await catalog(u)).json().flatMap((e:{variants:unknown[]})=>e.variants)).toHaveLength(84);
  expect((await db.admin.query('SELECT id,emotion_id,emotion_variant_id FROM app.emotional_records ORDER BY id')).rows).toEqual(before);
 });
});


// Prove that a catalog-only release cannot silently apply the independent audio migration.
describe.sequential('isolated 0046 rollout with 0047 still pending', () => {
 it('applies only 0046 and leaves 0047 untouched for a separate authorization', async () => {
  const catalogFile='0046_emotion_affection_reorganization.up.sql';
  const audioFile='0047_audio_aac_m4a.up.sql';
  const removed=await rollbackThroughMigration(db.migrator,catalogFile);
  // A lista cresce a cada migration nova: 0046 e 0047 vêm primeiro; todas as posteriores também ficam pendentes.
  expect(removed.slice(0,2)).toEqual([catalogFile,audioFile]);
  const laterPending=removed.slice(1);
  try {
   await assertDatabaseSecurityInvariants(db.runtime);
   await migrate(db.migrator,migrationDirectory,'up',[catalogFile],{allowedLaterPending:laterPending});
   const names=(await db.migrator.query<{name:string}>('SELECT name FROM migrations.applied ORDER BY name')).rows.map(row=>row.name);
   expect(names.at(-1)).toBe(catalogFile);
   expect(names).not.toContain(audioFile);
   await assertDatabaseSecurityInvariants(db.runtime);
   const count=(await db.admin.query(`SELECT count(*)::int AS n FROM app.emotion_variants v
     JOIN app.emotions e ON e.id=v.emotion_id WHERE v.is_active AND e.is_active`)).rows[0].n;
   expect(count).toBe(84);
  } finally {
   const remaining=(await db.migrator.query<{name:string}>('SELECT name FROM migrations.applied ORDER BY name')).rows.map(row=>row.name);
   if(!remaining.includes(catalogFile)) await migrate(db.migrator,migrationDirectory,'up',removed);
   else if(!remaining.includes(audioFile)) await migrate(db.migrator,migrationDirectory,'up',laterPending);
  }
 });
});
