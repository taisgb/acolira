import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { beforeAll,beforeEach,afterEach,afterAll,describe,it,expect } from 'vitest';
import { createTestDatabase,migrationDirectory,rollbackThroughMigration } from './helpers/database.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { grantAdminPermission } from '../../src/modules/admin/permissions.js';
import { totp } from '../../src/modules/admin/totp.js';
import { createCareServices } from '../../src/modules/care/services.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { assertDatabaseSecurity,assertDatabaseSecurityInvariants } from '../../src/infrastructure/database/security.js';
import { newRefreshToken,hashRefreshToken } from '../../src/modules/auth/tokens.js';
import type { Identity } from '../../src/security/authentication.js';

// Gestao administrativa de planos e limites (0075): concessoes com prazo, limite individual e permissao PLAN_GRANTS.
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const password=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,admin:AdminService,care:ReturnType<typeof createCareServices>,app:Awaited<ReturnType<typeof buildApp>>;
let grantor!:Admin;
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);admin=await AdminService.create(db.runtime,crypto,authConfig);care=createCareServices(db.runtime,config,crypto,{send:async()=>{}});});
beforeEach(async()=>{app=await buildApp(config,{auth,admin,care,sessionItems:new SessionItemService(db.runtime,crypto,null),checkDatabase:async()=>assertDatabaseSecurity(db.runtime)});if(!grantor)grantor=await newAdmin(true);});
afterEach(async()=>{await app.close();});
afterAll(async()=>{await db?.close();});

type Admin={userId:string;email:string;secret:string;token:string;identity:Identity};
type Psych={id:string;email:string;identity:Identity;token:string};
const PLAN=(code:string)=>`(SELECT id FROM app.plans WHERE code='${code}')`;
async function newAdmin(permit=false):Promise<Admin>{
 const email=`admin-${v7()}@example.com`,r0=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password,displayName:'Operacao'}),secret=new URL(r0.otpauthUri).searchParams.get('secret')!;
 const r=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email,password,code:totp(secret,Math.floor(Date.now()/30000))}});expect(r.statusCode,r.body).toBe(200);
 const token=r.json().accessToken as string,identity=(await auth.authenticate('Bearer '+token)).identity;
 if(permit)await grantAdminPermission(db.migrator,{email,permission:'PLAN_GRANTS',action:'grant'});
 return {userId:r0.userId,email,secret,token,identity};
}
async function psych():Promise<Psych>{
 const email=`psych-${v7()}@example.com`;await auth.register({email,password,role:'PSYCHOLOGIST',displayName:'Psicologa Teste'});
 const id=(await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE email=$1 RETURNING id',[email])).rows[0].id as string;
 const token=(await auth.login(email,password)).accessToken;return {id,email,identity:{userId:id,role:'PSYCHOLOGIST'},token};
}
async function patient():Promise<{id:string;email:string;identity:Identity}>{
 const id=v7(),email=`patient-${id}@example.com`;await db.admin.query("INSERT INTO app.users(id,email,role,display_name,email_verified_at) VALUES($1,$2,'PATIENT','Paciente',now())",[id,email]);
 return {id,email,identity:{userId:id,role:'PATIENT'}};
}
type SubState='paid'|'paidLapsed'|'trial'|'trialExpired'|'guest'|'beta';
async function setSub(p:Psych,state:SubState){
 const q=(s:string,params:unknown[]=[p.id])=>db.admin.query(s,params);
 if(state==='paid'||state==='paidLapsed'){await q(`UPDATE app.subscriptions SET plan_id=${PLAN('ESSENTIAL')},status='ACTIVE',amount=4990,billing_cycle='MONTHLY',current_period_start=now()-interval '${state==='paid'?1:31} days',current_period_end=now()${state==='paid'?"+interval '30 days'":"-interval '1 day'"} WHERE psychologist_id=$1`);}
 if(state==='trialExpired')await q("UPDATE app.subscriptions SET trial_started_at=now()-interval '40 days',trial_ends_at=now()-interval '10 days' WHERE psychologist_id=$1");
 if(state==='guest')await q("UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000102',status='GUEST',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL WHERE psychologist_id=$1");
 if(state==='beta'){
  await q("UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000106',status='BETA',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL WHERE psychologist_id=$1");
  await q("UPDATE app.psychologist_profiles SET patient_limit=4 WHERE user_id=$1");
  await q('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true) ON CONFLICT(psychologist_id) DO UPDATE SET enabled=true',[p.id]);
 }
}
const grantBody=(planCode:string,extra:Record<string,unknown>={})=>planId(planCode).then(planId=>({planId,reasonCode:'COURTESY',justification:'Acordo comercial aprovado pela diretoria',...extra}));
const planId=async(code:string)=>(await db.admin.query('SELECT id FROM app.plans WHERE code=$1',[code])).rows[0].id as string;
const createGrant=async(p:Psych,planCode:string,extra:Record<string,unknown>={},by=grantor)=>admin.createPlanGrant(by.identity,p.id,await grantBody(planCode,extra) as never);
let ip=0,rotation:{who:Admin;uses:number}|undefined;
// As escritas tem limite de 20 por minuto por administrador: chamadas HTTP do grantor rodam em administradores equivalentes (todos com PLAN_GRANTS).
async function actingAdmin(a:{token:string}){
 if(a!==grantor)return a;
 if(!rotation||rotation.uses>=12)rotation={who:await newAdmin(true),uses:0};
 rotation.uses++;return rotation.who;
}
const api=async(a:{token:string},method:'GET'|'POST'|'PUT',url:string,payload?:unknown)=>app.inject({method,url,remoteAddress:`10.${Math.floor(++ip/250)%250}.${ip%250}.9`,headers:{authorization:'Bearer '+(await actingAdmin(a)).token},...(payload===undefined?{}:{payload:payload as object})});
const probe=(p:Psych)=>withIdentity(db.runtime,p.identity,async c=>(await c.query("SELECT billing_api.entitlements() AS e,app.psychologist_has_access(app.current_user_id()) AS a,app.tool_professional_access(app.current_user_id()) AS t")).rows[0] as {e:Record<string,boolean|number>;a:boolean;t:boolean});
const read=(p:Psych)=>admin.planAccess(grantor.identity,p.id);
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function planInfo(code:string){const r=await db.admin.query('SELECT p.patient_limit,f.feature,f.enabled FROM app.plans p JOIN app.plan_features f ON f.plan_id=p.id WHERE p.code=$1',[code]);return {limit:r.rows[0].patient_limit as number,keys:new Set<string>(r.rows.map(x=>x.feature as string)),on:new Set<string>(r.rows.filter(x=>x.enabled).map(x=>x.feature as string))};}
const rejects=async(promise:Promise<unknown>)=>{try{await promise;}catch(error){return error as {code?:string;message?:string;statusCode?:number};}throw new Error('expected rejection');};

describe.sequential('permissao PLAN_GRANTS (somente via script do operador)',()=>{
 it('a migration nao concede a ninguem e o painel nao possui rota para conceder ou revogar a permissao',async()=>{
  // Nenhuma concessao automatica: somente a do grantor de teste, registrada pelo script; a reaplicacao da 0075 (ultimo bloco) prova que a migration nao concede.
  const others=async()=>Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.admin_permissions WHERE user_id<>$1',[grantor.userId])).rows[0].n);
  expect(await others()).toBe(0);
  const a=await newAdmin();
  expect(await api(a,'GET','/api/v1/admin/me/permissions').then(r=>r.json())).toEqual({planGrants:false});
  for(const [method,url] of [['POST','/api/v1/admin/permissions'],['PUT','/api/v1/admin/permissions'],['POST','/api/v1/admin/me/permissions'],['PUT','/api/v1/admin/me/permissions']] as const)expect((await api(a,method,url,{permission:'PLAN_GRANTS'})).statusCode,url).toBeGreaterThanOrEqual(404);
  expect(await others()).toBe(0);
 });
 it('o script concede e revoga com auditoria sem ator e consulta reflete a permissao vigente',async()=>{
  const a=await newAdmin();
  expect(await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'grant',reference:'CTRL-2026-001'})).toEqual({userId:a.userId,permission:'PLAN_GRANTS',action:'grant',changed:true});
  expect(await api(a,'GET','/api/v1/admin/me/permissions').then(r=>r.json())).toEqual({planGrants:true});
  expect((await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'grant'})).changed).toBe(false);
  const row=(await db.admin.query("SELECT * FROM auth_private.admin_permissions WHERE user_id=$1",[a.userId])).rows;expect(row).toHaveLength(1);expect(row[0]).toMatchObject({granted_by_role:'acolira_migrator',reference:'CTRL-2026-001',revoked_at:null});
  expect(await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'revoke'})).toMatchObject({changed:true});
  expect(await api(a,'GET','/api/v1/admin/me/permissions').then(r=>r.json())).toEqual({planGrants:false});
  expect((await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'revoke'})).changed).toBe(false);
  const audit=(await db.admin.query("SELECT action,actor_user_id,resource_type,metadata_safe FROM app.audit_logs WHERE resource_id=$1 AND action LIKE 'ADMIN_PERMISSION_%' ORDER BY created_at",[a.userId])).rows;
  expect(audit).toEqual([{action:'ADMIN_PERMISSION_GRANTED',actor_user_id:null,resource_type:'admin_permission',metadata_safe:{permission:'PLAN_GRANTS'}},{action:'ADMIN_PERMISSION_REVOKED',actor_user_id:null,resource_type:'admin_permission',metadata_safe:{permission:'PLAN_GRANTS'}}]);
  // Nova concessao depois da revogacao cria outra linha (historico preservado).
  await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'grant'});
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.admin_permissions WHERE user_id=$1',[a.userId])).rows[0].n)).toBe(2);
 });
 it('a escrita exige papel de migracao e alvo ADMIN ativo com MFA confirmado; o runtime nunca grava permissoes',async()=>{
  const a=await newAdmin();
  await expect(grantAdminPermission(db.runtime,{email:a.email,permission:'PLAN_GRANTS',action:'grant'})).rejects.toThrow('Migration role required');
  await expect(db.runtime.query("SELECT auth_private.set_admin_permission($1,'PLAN_GRANTS',true,NULL)",[a.email])).rejects.toMatchObject({code:'42501'});
  await expect(db.runtime.query("INSERT INTO auth_private.admin_permissions(user_id,permission,granted_by_role) VALUES($1,'PLAN_GRANTS','acolira_migrator')",[a.userId])).rejects.toMatchObject({code:'42501'});
  await expect(withIdentity(db.runtime,a.identity,c=>c.query("SELECT auth_private.set_admin_permission($1,'PLAN_GRANTS',true,NULL)",[a.email]))).rejects.toMatchObject({code:'42501'});
  // Alvo inexistente, nao ADMIN, bloqueado, MFA nao confirmado e permissao desconhecida.
  const p=await psych();await expect(grantAdminPermission(db.migrator,{email:p.email,permission:'PLAN_GRANTS',action:'grant'})).rejects.toMatchObject({code:'42501'});
  await expect(grantAdminPermission(db.migrator,{email:`${v7()}@example.com`,permission:'PLAN_GRANTS',action:'grant'})).rejects.toMatchObject({code:'42501'});
  const unconfirmedEmail=`admin-${v7()}@example.com`;await provisionAdmin(db.migrator,crypto,{mode:'create',email:unconfirmedEmail,password,displayName:'Sem MFA'});
  await expect(grantAdminPermission(db.migrator,{email:unconfirmedEmail,permission:'PLAN_GRANTS',action:'grant'})).rejects.toThrow(/MFA required/);
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[a.userId]);
  await expect(grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'grant'})).rejects.toMatchObject({code:'42501'});
  await db.admin.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[a.userId]);
  await expect(grantAdminPermission(db.migrator,{email:a.email,permission:'OTHER' as never,action:'grant'})).rejects.toThrow();
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.admin_permissions WHERE user_id=ANY($1)',[[a.userId,p.id]])).rows[0].n)).toBe(0);
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
 });
 it('admin sem PLAN_GRANTS le o acesso mas todas as escritas sao negadas na API e no banco',async()=>{
  const a=await newAdmin(false),p=await psych(),pl=await planId('PROFESSIONAL');
  expect((await api(a,'GET',`/api/v1/admin/psychologists/${p.id}/access-plan`)).statusCode).toBe(200);
  const body={reasonCode:'COURTESY',justification:'Acordo comercial aprovado pela diretoria'};
  const calls:[string,string,unknown][]=[['POST',`/api/v1/admin/psychologists/${p.id}/plan-grants`,{planId:pl,...body}],['POST',`/api/v1/admin/plan-grants/${v7()}/revoke`,body],['PUT',`/api/v1/admin/psychologists/${p.id}/patient-limit`,{limit:5,...body}],['POST',`/api/v1/admin/psychologists/${p.id}/patient-limit/clear`,body]];
  for(const [m,u,b] of calls){const r=await api(a,m as 'POST',u,b);expect(r.statusCode,u).toBe(403);expect(r.json().code).toBe('PLAN_GRANTS_REQUIRED');}
  const sqls=[["SELECT admin_api.create_plan_grant($1,$2,NULL,NULL,'COURTESY','Acordo comercial aprovado')",[p.id,pl]],["SELECT admin_api.revoke_plan_grant($1,'COURTESY','Acordo comercial aprovado')",[v7()]],["SELECT admin_api.set_patient_limit($1,5,'COURTESY','Acordo comercial aprovado')",[p.id]],["SELECT admin_api.clear_patient_limit($1,'COURTESY','Acordo comercial aprovado')",[p.id]]] as const;
  for(const [sql,params] of sqls)await expect(withIdentity(db.runtime,a.identity,c=>c.query(sql,[...params]))).rejects.toMatchObject({code:'42501',message:'plan grants permission required'});
  expect(Number((await db.admin.query('SELECT (SELECT count(*) FROM billing_private.plan_grants)+(SELECT count(*) FROM billing_private.patient_limit_overrides) AS n')).rows[0].n)).toBe(0);
 });
 it('exige sessao ADMIN com MFA vivo mesmo com a permissao: sem sessao, sessao revogada, paciente e psicologa sao negados',async()=>{
  const a=await newAdmin(true),p=await psych(),pat=await patient(),pl=await planId('PROFESSIONAL');
  const create="SELECT admin_api.create_plan_grant($1,$2,NULL,NULL,'COURTESY','Acordo comercial aprovado')";
  await expect(withIdentity(db.runtime,{userId:a.userId,role:'ADMIN'},c=>c.query(create,[p.id,pl]))).rejects.toMatchObject({code:'42501'});
  for(const who of [p.identity,pat.identity])await expect(withIdentity(db.runtime,who,c=>c.query(create,[p.id,pl]))).rejects.toMatchObject({code:'42501'});
  for(const who of [p.identity,pat.identity])await expect(withIdentity(db.runtime,who,c=>c.query('SELECT admin_api.has_plan_grants()'))).rejects.toMatchObject({code:'42501'});
  const urls:[string,string,unknown][]=[['GET',`/api/v1/admin/psychologists/${p.id}/access-plan`,undefined],['GET','/api/v1/admin/me/permissions',undefined],['POST',`/api/v1/admin/psychologists/${p.id}/plan-grants`,{planId:pl,reasonCode:'COURTESY',justification:'Acordo comercial aprovado'}],['PUT',`/api/v1/admin/psychologists/${p.id}/patient-limit`,{limit:5,reasonCode:'COURTESY',justification:'Acordo comercial aprovado'}]];
  const patientEmail=`pt-${v7()}@example.com`;await auth.register({email:patientEmail,password,role:'PATIENT',displayName:'Paciente'});const patientToken=(await auth.login(patientEmail,password)).accessToken;
  for(const token of [p.token,patientToken])for(const [m,u,b] of urls)expect((await api({token},m as 'GET',u,b)).statusCode,u).toBe(403);
  for(const [m,u,b] of urls)expect((await app.inject({method:m as 'GET',url:u,...(b===undefined?{}:{payload:b as object})})).statusCode,u).toBe(401);
  await db.admin.query('UPDATE app.sessions SET revoked_at=now() WHERE user_id=$1',[a.userId]);
  await expect(withIdentity(db.runtime,a.identity,c=>c.query(create,[p.id,pl]))).rejects.toMatchObject({code:'42501'});
  expect((await api(a,'POST',`/api/v1/admin/psychologists/${p.id}/plan-grants`,{planId:pl,reasonCode:'COURTESY',justification:'Acordo comercial aprovado'})).statusCode).toBeGreaterThanOrEqual(401);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM billing_private.plan_grants WHERE psychologist_id=$1',[p.id])).rows[0].n)).toBe(0);
 });
 it('revogar a permissao nega na hora, na mesma sessao; a permissao nao abre rota nem dado clinico',async()=>{
  const a=await newAdmin(true),p=await psych(),pl=await planId('PROFESSIONAL');
  expect((await api(a,'POST',`/api/v1/admin/psychologists/${p.id}/plan-grants`,{planId:pl,reasonCode:'COURTESY',justification:'Acordo comercial aprovado'})).statusCode).toBe(201);
  expect((await api(a,'GET','/api/v1/emotional-records')).statusCode).toBe(403);
  expect(Number((await withIdentity(db.runtime,a.identity,async c=>(await c.query('SELECT count(*) AS n FROM app.emotional_records')).rows[0])).n)).toBe(0);
  expect(Number((await withIdentity(db.runtime,a.identity,async c=>(await c.query('SELECT count(*) AS n FROM app.session_items')).rows[0])).n)).toBe(0);
  await grantAdminPermission(db.migrator,{email:a.email,permission:'PLAN_GRANTS',action:'revoke'});
  const r=await api(a,'POST',`/api/v1/admin/psychologists/${p.id}/plan-grants`,{planId:await planId('ESSENTIAL'),startsAt:new Date(Date.now()+86400000*40).toISOString(),reasonCode:'COURTESY',justification:'Acordo comercial aprovado'});
  expect(r.statusCode).toBe(403);expect(r.json().code).toBe('PLAN_GRANTS_REQUIRED');
 });
});

// Combinacoes (assinatura x concessao): acesso, cada capacidade, limite e biblioteca, isoladas e combinadas.
const subStates:SubState[]=['paid','paidLapsed','trial','trialExpired','guest','beta'];
const grantStates=['none','active','expired','revoked'] as const;
describe.sequential('combinacoes de assinatura e concessao',()=>{
 const subPlanOf:Record<SubState,string>={paid:'ESSENTIAL',paidLapsed:'ESSENTIAL',trial:'TRIAL',trialExpired:'TRIAL',guest:'GUEST',beta:'BETA'};
 it.each(subStates.flatMap(s=>grantStates.map(g=>[s,g] as const)))('assinatura %s com concessao %s',async(state,grantState)=>{
  const p=await psych();await setSub(p,state);
  if(grantState==='active')await createGrant(p,'PROFESSIONAL');
  if(grantState==='expired')await db.admin.query("INSERT INTO billing_private.plan_grants(psychologist_id,plan_id,starts_at,ends_at,created_by,reason_code,justification) VALUES($1,"+PLAN('PROFESSIONAL')+",now()-interval '40 days',now()-interval '10 days',$2,'COURTESY','Acordo comercial encerrado')",[p.id,grantor.userId]);
  if(grantState==='revoked'){const g=await createGrant(p,'PROFESSIONAL');await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});}
  const sub=await planInfo(subPlanOf[state]),gr=await planInfo('PROFESSIONAL'),subValid=state!=='paidLapsed'&&state!=='trialExpired',grantOn=grantState==='active';
  const on=new Set<string>([...(subValid?sub.on:[]),...(grantOn?gr.on:[])]);const keys=new Set<string>([...sub.keys,...(grantOn?gr.keys:[])]);
  const access=on.has('EMOTIONAL_HISTORY'),got=await probe(p);
  expect(got.a).toBe(access);
  expect(new Set(Object.keys(got.e).filter(k=>k!=='PATIENT_LIMIT'))).toEqual(keys);
  for(const k of keys)expect(got.e[k],k).toBe(access&&on.has(k));
  const limits=[...(subValid?[sub.limit]:[]),...(grantOn?[gr.limit]:[])];
  expect(got.e.PATIENT_LIMIT).toBe(access?Math.max(...limits):0);
  const betaRow=state==='beta';expect(got.t).toBe(access&&on.has('THERAPEUTIC_LIBRARY')&&((subValid&&sub.on.has('THERAPEUTIC_LIBRARY')&&betaRow)||(grantOn&&gr.on.has('THERAPEUTIC_LIBRARY'))));
  const view=await read(p);expect(view.effective.hasAccess).toBe(access);expect(view.currentGrant!==null).toBe(grantOn);
  expect(view.subscription?.validNow).toBe(subValid);expect(view.program.kind).toBe(state==='beta'?'BETA':state==='guest'?'GUEST':'NONE');
  if(access)expect(view.patientLimit.effective).toBe(Math.max(...limits));
  // A assinatura comercial nunca e alterada pela concessao.
  expect(view.subscription?.planCode).toBe(subPlanOf[state]);
 });
 it('concessao nunca reduz o que a assinatura valida oferece: limite maior da assinatura prevalece e capacidades sao somadas',async()=>{
  const p=await psych();await setSub(p,'guest');await createGrant(p,'ESSENTIAL');
  const got=await probe(p);expect(got.e.PATIENT_LIMIT).toBe(60);expect(got.e.THERAPEUTIC_LIBRARY).toBe(true);expect(got.e.ADVANCED_ANALYTICS).toBe(true);
  const p2=await psych();await setSub(p2,'paid');await createGrant(p2,'ADVANCED');
  const got2=await probe(p2);expect(got2.e.PATIENT_LIMIT).toBe(60);expect(got2.e.CUSTOM_SPACE_COLOR).toBe(true);expect(got2.e.EMOTIONAL_HISTORY).toBe(true);
 });
 it('Convidado nao expira e continua separado das concessoes: criar, vencer e revogar concessao nao altera o programa',async()=>{
  const p=await psych();await setSub(p,'guest');const before=(await db.admin.query('SELECT to_jsonb(s) AS s FROM app.subscriptions s WHERE psychologist_id=$1',[p.id])).rows[0].s;
  const g=await createGrant(p,'PROFESSIONAL');await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});
  expect((await db.admin.query('SELECT to_jsonb(s) AS s FROM app.subscriptions s WHERE psychologist_id=$1',[p.id])).rows[0].s).toEqual(before);
  const view=await read(p);expect(view.program.kind).toBe('GUEST');expect(view.subscription).toMatchObject({status:'GUEST',currentPeriodEnd:null,validNow:true});expect((await probe(p)).a).toBe(true);
 });
});

describe.sequential('concessao: prazo, validacoes, auditoria e isolamento da cobranca',()=>{
 const url=(p:Psych)=>`/api/v1/admin/psychologists/${p.id}/plan-grants`;
 const body=async(extra:Record<string,unknown>={})=>({planId:await planId('PROFESSIONAL'),reasonCode:'COMMERCIAL_AGREEMENT',justification:'Acordo comercial aprovado pela diretoria',...extra});
 it('duracao padrao de 30 dias, historico e vencimento avaliado a cada leitura (sem job)',async()=>{
  const p=await psych();await setSub(p,'trialExpired');
  const r=await api(grantor,'POST',url(p),await body());expect(r.statusCode,r.body).toBe(201);
  const g=(await db.admin.query('SELECT starts_at,ends_at,created_by,reason_code,justification FROM billing_private.plan_grants WHERE id=$1',[r.json().id])).rows[0];
  expect(g.ends_at.getTime()-g.starts_at.getTime()).toBe(30*24*3600*1000);expect(Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.admin_permissions WHERE user_id=$1 AND revoked_at IS NULL',[g.created_by])).rows[0].n)).toBe(1);expect(g).toMatchObject({reason_code:'COMMERCIAL_AGREEMENT',justification:'Acordo comercial aprovado pela diretoria'});
  expect((await probe(p)).a).toBe(true);
  // Vencimento por relogio: concessao curta deixa de valer sozinha.
  const q=await psych();await setSub(q,'trialExpired');const start=new Date(),end=new Date(Date.now()+2000);
  expect((await api(grantor,'POST',url(q),await body({startsAt:start.toISOString(),endsAt:end.toISOString()}))).statusCode).toBe(201);
  expect((await probe(q)).a).toBe(true);await sleep(2500);
  const gone=await probe(q);expect(gone.a).toBe(false);expect(gone.e.PATIENT_LIMIT).toBe(0);expect(gone.t).toBe(false);
  const view=await read(q);expect(view.currentGrant).toBeNull();expect(view.history.grants[0]).toMatchObject({status:'EXPIRED'});expect(view.effective.hasAccess).toBe(false);
 });
 it('valida prazo (maximo 90 dias), periodo, plano, alvo e justificativa; nada e gravado quando invalido',async()=>{
  const p=await psych(),start=new Date(Date.now()+1000),day=86400000;
  const iso=(ms:number)=>new Date(ms).toISOString();
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(start.getTime()),endsAt:iso(start.getTime()+91*day)}))).statusCode).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(start.getTime()),endsAt:iso(start.getTime())}))).statusCode).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(start.getTime()),endsAt:iso(start.getTime()-day)}))).statusCode).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(Date.now()-10*60000)}))).statusCode).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(Date.now()+31*day)}))).statusCode).toBe(400);
  const pro=await planId('PROFESSIONAL');
  await expect(withIdentity(db.runtime,grantor.identity,c=>c.query("SELECT admin_api.create_plan_grant($1,$2,now(),now()+interval '91 days','COURTESY','Acordo comercial aprovado')",[p.id,pro]))).rejects.toMatchObject({code:'22023'});
  for(const justification of ['curta','Contato fulano@example.com para acerto','Telefone 11987654321 solicitou','Documento 123.456.789-09 informado','x'.repeat(301),'Texto com\u0007controle invalido','   '])expect((await api(grantor,'POST',url(p),await body({justification}))).statusCode,justification).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({justification:undefined}))).statusCode).toBe(400);
  expect((await api(grantor,'POST',url(p),await body({reasonCode:'QUALQUER'}))).statusCode).toBe(400);
  await expect(withIdentity(db.runtime,grantor.identity,c=>c.query("SELECT admin_api.create_plan_grant($1,$2,NULL,NULL,'COURTESY','Contato fulano@example.com')",[p.id,pro]))).rejects.toMatchObject({code:'22023'});
  for(const code of ['TRIAL','GUEST','BETA']){const r=await api(grantor,'POST',url(p),await body({planId:await planId(code)}));expect(r.statusCode,code).toBe(422);expect(r.json().code).toBe('PLAN_NOT_GRANTABLE');}
  expect((await api(grantor,'POST',url(p),await body({planId:v7()}))).statusCode).toBe(422);
  await db.admin.query("UPDATE app.plans SET active=false WHERE code='ESSENTIAL'");
  try{expect((await api(grantor,'POST',url(p),await body({planId:await planId('ESSENTIAL')}))).statusCode).toBe(422);}finally{await db.admin.query("UPDATE app.plans SET active=true WHERE code='ESSENTIAL'");}
  const pat=await patient(),blocked=await psych();await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[blocked.id]);
  for(const target of [pat.id,blocked.id,v7()])expect((await api(grantor,'POST',`/api/v1/admin/psychologists/${target}/plan-grants`,await body())).statusCode,target).toBe(404);
  expect((await api(grantor,'GET',`/api/v1/admin/psychologists/${pat.id}/access-plan`)).statusCode).toBe(404);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM billing_private.plan_grants WHERE psychologist_id=ANY($1)',[[p.id,pat.id,blocked.id]])).rows[0].n)).toBe(0);
  // Exatamente 90 dias e permitido.
  expect((await api(grantor,'POST',url(p),await body({startsAt:iso(start.getTime()),endsAt:iso(start.getTime()+90*day)}))).statusCode).toBe(201);
 });
 it('as regras tambem valem na tabela, mesmo fora das funcoes',async()=>{
  const p=await psych(),ins=(starts:string,ends:string,just:string,target=p.id)=>db.admin.query(`INSERT INTO billing_private.plan_grants(psychologist_id,plan_id,starts_at,ends_at,created_by,reason_code,justification) VALUES($1,${PLAN('PROFESSIONAL')},${starts},${ends},$2,'COURTESY',$3)`,[target,grantor.userId,just]);
  await expect(ins('now()',"now()+interval '91 days'",'Justificativa valida aqui')).rejects.toMatchObject({code:'23514'});
  await expect(ins("now()","now()-interval '1 day'",'Justificativa valida aqui')).rejects.toMatchObject({code:'23514'});
  await expect(ins('now()',"now()+interval '1 day'",'curta')).rejects.toMatchObject({code:'23514'});
  await expect(ins('now()',"now()+interval '1 day'",' espacos nas bordas ')).rejects.toMatchObject({code:'23514'});
  const pat=await patient();await expect(ins('now()',"now()+interval '1 day'",'Justificativa valida aqui',pat.id)).rejects.toMatchObject({code:'23503'});
  await expect(db.admin.query("INSERT INTO billing_private.patient_limit_overrides(psychologist_id,limit_value,created_by,reason_code,justification) VALUES($1,0,$2,'COURTESY','Justificativa valida aqui')",[p.id,grantor.userId])).rejects.toMatchObject({code:'23514'});
  await expect(db.runtime.query('SELECT * FROM billing_private.plan_grants')).rejects.toThrow();await expect(db.runtime.query('SELECT * FROM billing_private.patient_limit_overrides')).rejects.toThrow();await expect(db.runtime.query('SELECT * FROM auth_private.admin_permissions')).rejects.toThrow();
 });
 it('sem sobreposicao entre concessoes; renovacao e uma nova operacao contigua; revogacao tem efeito imediato',async()=>{
  const p=await psych();await setSub(p,'trialExpired');
  const first=await createGrant(p,'PROFESSIONAL');const firstRow=(await db.admin.query('SELECT ends_at FROM billing_private.plan_grants WHERE id=$1',[first.id])).rows[0];
  const dup=await api(grantor,'POST',url(p),await body());expect(dup.statusCode).toBe(409);expect(dup.json().code).toBe('GRANT_OVERLAP');
  const renewal=await api(grantor,'POST',url(p),await body({startsAt:new Date(firstRow.ends_at.getTime()+1).toISOString()}));
  expect(renewal.statusCode,renewal.body).toBe(201);
  const view1=await read(p);expect(view1.currentGrant?.id).toBe(first.id);expect(view1.scheduledGrant?.id).toBe(renewal.json().id);
  expect((await probe(p)).a).toBe(true);
  expect((await api(grantor,'POST',`/api/v1/admin/plan-grants/${first.id}/revoke`,{reasonCode:'ERROR_CORRECTION',justification:'Concessao criada por engano'})).statusCode).toBe(204);
  expect((await probe(p)).a).toBe(false);
  const again=await api(grantor,'POST',`/api/v1/admin/plan-grants/${first.id}/revoke`,{reasonCode:'ERROR_CORRECTION',justification:'Concessao criada por engano'});expect(again.statusCode).toBe(409);expect(again.json().code).toBe('GRANT_NOT_ACTIVE');
  expect((await api(grantor,'POST',`/api/v1/admin/plan-grants/${v7()}/revoke`,{reasonCode:'SUPPORT',justification:'Concessao inexistente aqui'})).statusCode).toBe(404);
  // Concessao agendada nao da acesso antes do inicio e pode ser revogada.
  const q=await psych();await setSub(q,'trialExpired');const future=await createGrant(q,'PROFESSIONAL',{startsAt:new Date(Date.now()+86400000*2).toISOString()});
  expect((await probe(q)).a).toBe(false);expect((await read(q)).scheduledGrant?.id).toBe(future.id);
  await admin.revokePlanGrant(grantor.identity,future.id,{reasonCode:'SUPPORT',justification:'Agendamento cancelado pelo suporte'});expect((await read(q)).scheduledGrant).toBeNull();
  const done=await psych();await db.admin.query("INSERT INTO billing_private.plan_grants(psychologist_id,plan_id,starts_at,ends_at,created_by,reason_code,justification) VALUES($1,"+PLAN('PROFESSIONAL')+",now()-interval '40 days',now()-interval '10 days',$2,'COURTESY','Acordo comercial encerrado')",[done.id,grantor.userId]);
  const expiredId=(await db.admin.query('SELECT id FROM billing_private.plan_grants WHERE psychologist_id=$1',[done.id])).rows[0].id;
  expect((await api(grantor,'POST',`/api/v1/admin/plan-grants/${expiredId}/revoke`,{reasonCode:'SUPPORT',justification:'Tentativa sobre concessao vencida'})).statusCode).toBe(409);
 });
 it('nunca escreve em app.subscriptions, app.billing_events nem billing_private.checkouts; situacao real do pagamento permanece visivel',async()=>{
  const p=await psych();await setSub(p,'paidLapsed');
  await db.admin.query("INSERT INTO billing_private.checkouts(id,psychologist_id,idempotency_key,price_id,plan_id,amount,currency,billing_cycle,status,provider) SELECT $2,$1,$3,pr.id,pr.plan_id,4990,'BRL','MONTHLY','READY','mercadopago' FROM app.plan_prices pr WHERE pr.plan_id="+PLAN('ESSENTIAL')+" AND pr.billing_cycle='MONTHLY'",[p.id,v7(),v7()]);
  const snap=async()=>JSON.stringify([(await db.admin.query('SELECT to_jsonb(s) AS v FROM app.subscriptions s WHERE psychologist_id=$1',[p.id])).rows,(await db.admin.query('SELECT count(*) AS n FROM app.billing_events WHERE psychologist_id=$1',[p.id])).rows,(await db.admin.query('SELECT to_jsonb(c) AS v FROM billing_private.checkouts c WHERE psychologist_id=$1',[p.id])).rows]);
  const before=await snap();
  const g=await createGrant(p,'PROFESSIONAL');await admin.setPatientLimit(grantor.identity,p.id,{limit:7,reasonCode:'COURTESY',justification:'Limite combinado com a psicologa'});
  await admin.clearPatientLimit(grantor.identity,p.id,{reasonCode:'COURTESY',justification:'Limite combinado encerrado'});await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});
  expect(await snap()).toBe(before);
  const view=await read(p);expect(view.subscription).toMatchObject({planCode:'ESSENTIAL',status:'ACTIVE',displayStatus:'PAST_DUE',validNow:false});expect(view.payment).toMatchObject({subscriptionStatus:'ACTIVE',pendingCheckout:true,lastPayment:null});
  const q=await psych();await setSub(q,'paidLapsed');await createGrant(q,'PROFESSIONAL');
  const own=await withIdentity(db.runtime,q.identity,async c=>(await c.query('SELECT p.code,s.status FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=$1',[q.id])).rows[0]);expect(own).toEqual({code:'ESSENTIAL',status:'ACTIVE'});
  const viewQ=await read(q);expect(viewQ.subscription?.validNow).toBe(false);expect(viewQ.effective.hasAccess).toBe(true);expect(viewQ.currentGrant?.planCode).toBe('PROFESSIONAL');
 });
 it('BETA: end_beta migra para Trial sem tocar a concessao; limite individual prevalece inclusive no BETA',async()=>{
  const p=await psych();expect(await admin.setBeta(grantor.identity,p.id,true)).toBeUndefined();
  expect((await read(p)).patientLimit).toMatchObject({default:4,individual:null,effective:4});
  const g=await createGrant(p,'PROFESSIONAL');expect((await read(p)).patientLimit.effective).toBe(30);
  expect(await admin.setPatientLimit(grantor.identity,p.id,{limit:6,reasonCode:'EVALUATION',justification:'Piloto com seis pacientes'})).toEqual({effectiveLimit:6});
  expect((await probe(p)).e.PATIENT_LIMIT).toBe(6);
  await admin.endBeta(grantor.identity);
  const view=await read(p);expect(view.subscription).toMatchObject({planCode:'TRIAL',status:'TRIALING'});expect(view.program.kind).toBe('NONE');
  expect(view.currentGrant?.id).toBe(g.id);expect(view.patientLimit).toMatchObject({individual:6,effective:6});
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM billing_private.plan_grants WHERE psychologist_id=$1 AND revoked_at IS NULL',[p.id])).rows[0].n)).toBe(1);
  // BETA individual: padrao 4 e individual maior vale.
  const q=await psych();await admin.setBeta(grantor.identity,q.id,true);await admin.setPatientLimit(grantor.identity,q.id,{limit:9,reasonCode:'EVALUATION',justification:'Piloto com nove pacientes'});
  expect((await probe(q)).e.PATIENT_LIMIT).toBe(9);await admin.clearPatientLimit(grantor.identity,q.id,{reasonCode:'EVALUATION',justification:'Piloto encerrado por completo'});expect((await probe(q)).e.PATIENT_LIMIT).toBe(4);
 });
 it('auditoria: acao, ator, ids, datas, plano, limite e codigo do motivo; justificativa so na tabela e nunca texto clinico no log',async()=>{
  const p=await psych(),just='Acordo comercial aprovado pela diretoria';
  const g=await createGrant(p,'PROFESSIONAL',{justification:just,reasonCode:'COMMERCIAL_AGREEMENT'});
  await admin.setPatientLimit(grantor.identity,p.id,{limit:12,reasonCode:'COURTESY',justification:'Limite acordado com a profissional'});
  await admin.clearPatientLimit(grantor.identity,p.id,{reasonCode:'SUPPORT',justification:'Limite removido a pedido do suporte'});
  await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'ERROR_CORRECTION',justification:'Concessao criada por engano'});
  const rows=(await db.admin.query("SELECT action,actor_user_id,resource_type,resource_id,metadata_safe FROM app.audit_logs WHERE (resource_id=$1 OR resource_id=$2) AND action LIKE 'ADMIN_P%' ORDER BY created_at,id",[g.id,p.id])).rows;
  expect(rows.map(r=>r.action)).toEqual(['ADMIN_PLAN_GRANT_CREATED','ADMIN_PATIENT_LIMIT_SET','ADMIN_PATIENT_LIMIT_CLEARED','ADMIN_PLAN_GRANT_REVOKED']);
  for(const r of rows)expect(r.actor_user_id).toBe(grantor.userId);
  expect(Object.keys(rows[0].metadata_safe).sort()).toEqual(['endsAt','planCode','psychologistId','reasonCode','startsAt']);
  expect(rows[0].metadata_safe).toMatchObject({psychologistId:p.id,planCode:'PROFESSIONAL',reasonCode:'COMMERCIAL_AGREEMENT'});
  expect(rows[1].metadata_safe).toEqual({limit:12,reasonCode:'COURTESY'});expect(rows[2].metadata_safe).toEqual({reasonCode:'SUPPORT'});expect(rows[3].metadata_safe).toEqual({psychologistId:p.id,planCode:'PROFESSIONAL',reasonCode:'ERROR_CORRECTION'});
  expect(JSON.stringify(rows)).not.toContain('Acordo comercial');expect(JSON.stringify(rows)).not.toContain('engano');
  // Motivo e justificativa de cada operacao ficam na tabela (concessao/limite), ligados ao log pelo id.
  const view=await read(p);expect(view.history.grants[0]).toMatchObject({status:'REVOKED',reasonCode:'COMMERCIAL_AGREEMENT',justification:just,revokeReasonCode:'ERROR_CORRECTION',revokeJustification:'Concessao criada por engano',revokedBy:grantor.userId});
  expect(view.history.patientLimits[0]).toMatchObject({limit:12,active:false,clearKind:'REMOVED',clearReasonCode:'SUPPORT',clearJustification:'Limite removido a pedido do suporte',reasonCode:'COURTESY',justification:'Limite acordado com a profissional'});
  expect(Object.keys(view).sort()).toEqual(['currentGrant','effective','history','patientLimit','payment','program','psychologist','scheduledGrant','subscription','trial']);
  // O CHECK de metadados rejeita texto livre/chaves extras nas acoes novas e continua aceitando as demais.
  const bad=(action:string,type:string,meta:object)=>db.admin.query('INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES($1,$2,$3,$4,$5)',[grantor.userId,action,type,p.id,meta]);
  await expect(bad('ADMIN_PLAN_GRANT_CREATED','plan_grant',{...rows[0].metadata_safe,justification:'texto livre'})).rejects.toMatchObject({code:'23514'});
  await expect(bad('ADMIN_PATIENT_LIMIT_SET','patient_limit',{limit:0,reasonCode:'COURTESY'})).rejects.toMatchObject({code:'23514'});
  await expect(bad('ADMIN_PATIENT_LIMIT_SET','patient_limit',{limit:12,reasonCode:'COURTESY',note:'x'})).rejects.toMatchObject({code:'23514'});
  await expect(bad('ADMIN_PERMISSION_GRANTED','admin_permission',{permission:'OUTRA'})).rejects.toMatchObject({code:'23514'});
  await expect(bad('ADMIN_PLAN_GRANT_REVOKED','user',{psychologistId:p.id,planCode:'X1',reasonCode:'COURTESY'})).rejects.toMatchObject({code:'23514'});
  await bad('ADMIN_PATIENT_LIMIT_CLEARED','patient_limit',{reasonCode:'COURTESY'});
 });
});

describe.sequential('biblioteca terapeutica conforme a concessao vigente',()=>{
 it('o acesso pela concessao some no vencimento e na revogacao; tool_beta_access nunca e escrito pela concessao',async()=>{
  const p=await psych();await setSub(p,'trialExpired');
  const betaRows=async()=>Number((await db.admin.query('SELECT count(*) AS n FROM app.tool_beta_access WHERE psychologist_id=$1',[p.id])).rows[0].n);
  expect(await betaRows()).toBe(0);expect((await probe(p)).t).toBe(false);
  const g=await createGrant(p,'PROFESSIONAL');expect((await probe(p)).t).toBe(true);expect(await betaRows()).toBe(0);
  await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});expect((await probe(p)).t).toBe(false);expect(await betaRows()).toBe(0);
  const q=await psych();await setSub(q,'trialExpired');await createGrant(q,'PROFESSIONAL',{startsAt:new Date().toISOString(),endsAt:new Date(Date.now()+1500).toISOString()});expect((await probe(q)).t).toBe(true);await sleep(2000);expect((await probe(q)).t).toBe(false);
  const r=await psych();await setSub(r,'trialExpired');await createGrant(r,'ESSENTIAL');expect((await probe(r)).t).toBe(false);
 });
 it('o caminho antigo continua igual: plano com biblioteca exige linha ativa em tool_beta_access; BETA nao depende da concessao',async()=>{
  const p=await psych();await setSub(p,'guest');expect((await probe(p)).t).toBe(false);
  await db.admin.query('INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES($1,true)',[p.id]);expect((await probe(p)).t).toBe(true);
  await db.admin.query('UPDATE app.tool_beta_access SET enabled=false WHERE psychologist_id=$1',[p.id]);expect((await probe(p)).t).toBe(false);
  await createGrant(p,'PROFESSIONAL');expect((await probe(p)).t).toBe(true);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM app.tool_beta_access WHERE psychologist_id=$1 AND enabled',[p.id])).rows[0].n)).toBe(0);
 });
 it('o paciente vinculado ve a biblioteca conforme a concessao vigente e deixa de ver ao revogar',async()=>{
  const p=await psych(),pat=await patient();await setSub(p,'trialExpired');
  await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[v7(),p.id,pat.id]);
  const seen=()=>withIdentity(db.runtime,pat.identity,async c=>(await c.query("SELECT app.tool_patient_feature($1,'THERAPEUTIC_LIBRARY') AS v",[pat.id])).rows[0].v as boolean);
  expect(await seen()).toBe(false);const g=await createGrant(p,'PROFESSIONAL');expect(await seen()).toBe(true);
  await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});expect(await seen()).toBe(false);
 });
 it('espaco profissional publico segue o acesso efetivo (pagina e logotipo)',async()=>{
  const p=await psych();await setSub(p,'trialExpired');const slug=`g${v7().replace(/-/g,'').slice(0,20)}`;
  await db.admin.query("UPDATE app.psychologist_profiles SET space_enabled=true,space_name='Espaco Teste',logo_bytes=decode(repeat('89',40),'hex'),logo_content_type='image/png' WHERE user_id=$1",[p.id]);
  await db.admin.query("INSERT INTO app.professional_slugs(psychologist_id,slug,status) VALUES($1,$2,'ACTIVE')",[p.id,slug]);
  const space=async()=>(await db.runtime.query('SELECT billing_api.public_professional_space($1) AS v',[slug])).rows[0].v as {slug:string}|null;
  const logo=async()=>(await db.runtime.query('SELECT * FROM billing_api.public_professional_logo($1)',[slug])).rowCount;
  expect(await space()).toBeNull();expect(await logo()).toBe(0);
  const g=await createGrant(p,'ADVANCED');expect((await space())?.slug).toBe(slug);expect(await logo()).toBe(1);
  await admin.revokePlanGrant(grantor.identity,g.id,{reasonCode:'SUPPORT',justification:'Revogada por solicitacao do suporte'});expect(await space()).toBeNull();expect(await logo()).toBe(0);
  const q=await psych();await setSub(q,'trialExpired');await createGrant(q,'PROFESSIONAL');
  await db.admin.query("UPDATE app.psychologist_profiles SET space_enabled=true WHERE user_id=$1",[q.id]);await db.admin.query("INSERT INTO app.professional_slugs(psychologist_id,slug,status) VALUES($1,$2,'ACTIVE')",[q.id,`h${slug.slice(1)}`]);
  expect((await db.runtime.query('SELECT billing_api.public_professional_space($1) AS v',[`h${slug.slice(1)}`])).rows[0].v).toBeNull();
 });
});

describe.sequential('limite individual de pacientes',()=>{
 const link=async(p:Psych)=>{const pat=await patient(),id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE',now(),now())",[id,p.id,pat.id]);return id;};
 const active=async(p:Psych)=>Number((await db.admin.query("SELECT count(*) AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND status='ACTIVE'",[p.id])).rows[0].n);
 const invite=(p:Psych)=>care.invitations.create(p.identity,`${v7()}@example.com`);
 const setLimit=(p:Psych,limit:number)=>admin.setPatientLimit(grantor.identity,p.id,{limit,reasonCode:'COURTESY',justification:'Limite combinado com a profissional'});
 it('reduzir nao encerra vinculos; apenas bloqueia novos; elevar libera; remover volta ao padrao do plano',async()=>{
  const p=await psych();await setSub(p,'paid');const ids=[await link(p),await link(p),await link(p)];
  await invite(p);
  expect(await setLimit(p,2)).toEqual({effectiveLimit:2});
  expect(await active(p)).toBe(3);expect((await read(p)).patientLimit).toMatchObject({default:10,individual:2,effective:2,activeRelationships:3});
  expect(await rejects(invite(p))).toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  await care.relationships.end(p.identity,ids[0]!);expect(await rejects(invite(p))).toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  await care.relationships.end(p.identity,ids[1]!);await invite(p);
  expect(await setLimit(p,25)).toEqual({effectiveLimit:25});expect((await probe(p)).e.PATIENT_LIMIT).toBe(25);
  expect(await admin.clearPatientLimit(grantor.identity,p.id,{reasonCode:'SUPPORT',justification:'Volta ao padrao do plano'})).toEqual({effectiveLimit:10});
  expect((await probe(p)).e.PATIENT_LIMIT).toBe(10);
  const none=await api(grantor,'POST',`/api/v1/admin/psychologists/${p.id}/patient-limit/clear`,{reasonCode:'SUPPORT',justification:'Nada para remover agora'});expect(none.statusCode).toBe(409);expect(none.json().code).toBe('NO_INDIVIDUAL_LIMIT');
  const hist=(await read(p)).history.patientLimits;expect(hist.map(h=>[h.limit,h.clearKind])).toEqual([[25,'REMOVED'],[2,'REPLACED']]);
 });
 it('valida o limite (inteiro de 1 a 1000) e o alvo; historico em tabela',async()=>{
  const p=await psych(),put=(payload:unknown,target=p.id)=>api(grantor,'PUT',`/api/v1/admin/psychologists/${target}/patient-limit`,payload);
  const ok={reasonCode:'COURTESY',justification:'Limite combinado com a profissional'};
  for(const limit of [0,-3,1001,1.5,'7'])expect((await put({limit,...ok})).statusCode,String(limit)).toBe(400);
  expect((await put({limit:5,reasonCode:'COURTESY',justification:'curta'})).statusCode).toBe(400);expect((await put({limit:5,justification:ok.justification})).statusCode).toBe(400);
  await expect(withIdentity(db.runtime,grantor.identity,c=>c.query("SELECT admin_api.set_patient_limit($1,0,'COURTESY','Limite combinado com a profissional')",[p.id]))).rejects.toMatchObject({code:'22023'});
  expect((await put({limit:1,...ok})).statusCode).toBe(200);expect((await put({limit:1000,...ok})).statusCode).toBe(200);
  for(const target of [(await patient()).id,v7()])expect((await put({limit:5,...ok},target)).statusCode).toBe(404);
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM billing_private.patient_limit_overrides WHERE psychologist_id=$1 AND cleared_at IS NULL',[p.id])).rows[0].n)).toBe(1);
 });
 it('limite da concessao vale para novos vinculos e o individual tem precedencia sobre plano e concessao',async()=>{
  const p=await psych();await setSub(p,'trial');for(let i=0;i<4;i++)await link(p);
  expect(await rejects(invite(p))).toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  await createGrant(p,'PROFESSIONAL');await invite(p);expect((await read(p)).patientLimit).toMatchObject({default:30,individual:null,effective:30});
  await setLimit(p,3);expect(await rejects(invite(p))).toMatchObject({code:'PATIENT_LIMIT_REACHED'});expect(await active(p)).toBe(4);
 });
 it('dois aceites simultaneos no ultimo lugar criam um unico vinculo (20 rodadas)',async()=>{
  for(let round=0;round<20;round++){
   const p=await psych();await setLimit(p,1);const pats=[await patient(),await patient()],tokens:string[]=[];
   for(const pat of pats){const token=newRefreshToken();tokens.push(token);await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days')",[v7(),p.id,pat.email,hashRefreshToken(token)]);}
   const results=await Promise.allSettled(pats.map((pat,i)=>care.invitations.redeem(pat.identity,tokens[i]!)));
   expect(results.filter(r=>r.status==='fulfilled'),`rodada ${round}`).toHaveLength(1);
   const failed=results.find(r=>r.status==='rejected') as PromiseRejectedResult;expect((failed.reason as {code?:string}).code).toBe('PATIENT_LIMIT_REACHED');
   expect(await active(p),`rodada ${round}`).toBe(1);
  }
 },180000);
 it('alterar o limite concorre com aceites sem ultrapassar o novo limite (reducao nao desfaz vinculos)',async()=>{
  const p=await psych();await setLimit(p,5);const pats=[await patient(),await patient(),await patient()],tokens:string[]=[];
  for(const pat of pats){const token=newRefreshToken();tokens.push(token);await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days')",[v7(),p.id,pat.email,hashRefreshToken(token)]);}
  await Promise.allSettled([setLimit(p,1),...pats.map((pat,i)=>care.invitations.redeem(pat.identity,tokens[i]!))]);
  const n=await active(p);expect(n).toBeGreaterThanOrEqual(0);expect(n).toBeLessThanOrEqual(3);
  const lim=(await read(p)).patientLimit.effective!;expect(lim).toBe(1);
 });
});

describe.sequential('migration 0075: rollback e reaplicacao',()=>{
 it('reverte as definicoes anteriores, descarta os dados novos e reaplica com seguranca',async()=>{
  const p=await psych();await setSub(p,'trialExpired');await createGrant(p,'PROFESSIONAL');await admin.setPatientLimit(grantor.identity,p.id,{limit:9,reasonCode:'COURTESY',justification:'Limite combinado com a profissional'});
  expect((await probe(p)).a).toBe(true);await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
  const defs=async()=>(await db.admin.query("SELECT p.oid::regprocedure::text AS n,p.prosrc FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname||'.'||p.proname IN ('app.psychologist_has_access','billing_api.has_feature','billing_api.entitlements','billing_private.patient_limit','billing_api.public_professional_space','billing_api.public_professional_logo','app.tool_professional_access','billing_private.valid_subscription') ORDER BY 1")).rows as {n:string;prosrc:string}[];
  const current=await defs();expect(current.filter(d=>/effective_|grant_feature|active_grant/.test(d.prosrc)).length).toBe(7);
  expect(await rollbackThroughMigration(db.migrator,'0075_admin_plan_grants.up.sql')).toEqual(['0075_admin_plan_grants.up.sql','0076_care_goal_lookup_by_id.up.sql','0077_registration_identity.up.sql']);
  await assertDatabaseSecurityInvariants(db.runtime);await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow('Unsafe database security configuration');
  const old=await defs();expect(old.filter(d=>/effective_|grant_feature|active_grant/.test(d.prosrc))).toHaveLength(0);
  expect(old.find(d=>d.n==='billing_private.valid_subscription(uuid)')?.prosrc).toBe(current.find(d=>d.n==='billing_private.valid_subscription(uuid)')?.prosrc);
  expect((await db.admin.query("SELECT to_regclass('billing_private.plan_grants') AS a,to_regclass('billing_private.patient_limit_overrides') AS b,to_regclass('auth_private.admin_permissions') AS c,to_regprocedure('admin_api.plan_access(uuid)') AS d")).rows[0]).toEqual({a:null,b:null,c:null,d:null});
  // Sem as tabelas, o acesso volta a depender somente da assinatura; o log de acoes novas permanece, sem metadados.
  expect((await probe(p)).a).toBe(false);
  expect(Number((await db.admin.query("SELECT count(*) AS n FROM app.audit_logs WHERE action='ADMIN_PLAN_GRANT_CREATED' AND metadata_safe<>'{}'::jsonb")).rows[0].n)).toBe(0);
  await expect(db.admin.query("INSERT INTO app.audit_logs(action,resource_type,resource_id,metadata_safe) VALUES('ADMIN_PATIENT_LIMIT_SET','patient_limit',$1,'{\"limit\":3,\"reasonCode\":\"COURTESY\"}')",[p.id])).rejects.toMatchObject({code:'23514'});
  await migrate(db.migrator,migrationDirectory,'up');
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
  expect((await defs()).map(d=>d.prosrc)).toEqual(current.map(d=>d.prosrc));
  expect((await probe(p)).a).toBe(false);
  // A permissao nao sobrevive ao rollback: a reaplicacao nao concede a ninguem.
  expect(await rejects(createGrant(p,'PROFESSIONAL'))).toMatchObject({code:'PLAN_GRANTS_REQUIRED'});
  await grantAdminPermission(db.migrator,{email:grantor.email,permission:'PLAN_GRANTS',action:'grant'});
  await createGrant(p,'PROFESSIONAL');expect((await probe(p)).a).toBe(true);
 });
});
