import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect,vi} from 'vitest';
import {createTestDatabase,migrationDirectory,rollbackThroughMigration} from './helpers/database.js';
// Senha de teste gerada a cada execução (não é segredo; evita literal no código).
const logProbePassword=`teste-${randomBytes(9).toString('hex')}`;
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {AdminService} from '../../src/modules/admin/service.js';
import {provisionAdmin} from '../../src/modules/admin/provision.js';
import {totp} from '../../src/modules/admin/totp.js';
import {AccountService} from '../../src/modules/account/service.js';
import {AccountRecoveryService} from '../../src/modules/account-recovery/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {GoalService} from '../../src/modules/goals/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {migrate} from '../../src/infrastructure/database/migrate.js';
import {assertDatabaseSecurity,assertDatabaseSecurityInvariants} from '../../src/infrastructure/database/security.js';
import {hashRefreshToken} from '../../src/modules/auth/tokens.js';
import type {EmailDelivery,EmailMessage} from '../../src/infrastructure/email/service.js';
import type {Identity} from '../../src/security/authentication.js';

// Recuperacao de conta encerrada pelo proprio titular (0073). Reutiliza os padroes de account.test.ts e patient-email-identity.test.ts.
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Mail implements EmailDelivery {messages:EmailMessage[]=[];async send(m:EmailMessage){this.messages.push(m);}}
const mail=new Mail();
const adminPassword=randomBytes(24).toString('hex');
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,adminService:AdminService,care:ReturnType<typeof createCareServices>,account:AccountService,recovery:AccountRecoveryService,items:SessionItemService,goals:GoalService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;password:string;token:string;identity:Identity};
const emotionId='01996c00-0000-7000-8000-000000000001';
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);adminService=await AdminService.create(db.runtime,crypto,authConfig);account=new AccountService(db.runtime,auth,crypto,mail);recovery=await AccountRecoveryService.create(db.runtime,crypto);care=createCareServices(db.runtime,config,crypto,mail);items=new SessionItemService(db.runtime,crypto,null);goals=new GoalService(db.runtime,crypto);});
const build=async()=>buildApp(config,{auth,admin:adminService,account,accountRecovery:recovery,care,sessionItems:items,goals,checkDatabase:async()=>{}});
beforeEach(async()=>{mail.messages=[];await db.admin.query('TRUNCATE auth_private.account_outbox,care_private.mail_outbox,auth_private.account_recovery_buckets');app=await build();});
afterEach(async()=>{await app.close();});
afterAll(async()=>{await db.close();});

let ipCounter=0;const nextIp=()=>`10.${Math.floor(++ipCounter/250)%250}.${ipCounter%250}.${(ipCounter%7)+1}`;
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'):Promise<User>{const email=v7()+'@example.com',password=randomBytes(24).toString('hex');await auth.register({email,password,role,displayName:'Recovery fixture'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);return {id:verified.identity.userId,email,password,token:pair.accessToken,identity:{...verified.identity,sessionId:verified.sessionId} as Identity};}
const callMe=(u:User,route:string,payload:object)=>app.inject({method:'POST',url:'/api/v1/me/'+route,headers:{authorization:'Bearer '+u.token},payload});
const close=(u:User)=>callMe(u,'close-account',{currentPassword:u.password,confirmDeactivation:true,acknowledgeDataRetention:true});
const requestHttp=(email:string,remoteAddress=nextIp())=>app.inject({method:'POST',url:'/api/v1/account-recovery/request',remoteAddress,payload:{email}});
const confirmHttp=(payload:object,remoteAddress=nextIp())=>app.inject({method:'POST',url:'/api/v1/account-recovery/confirm',remoteAddress,payload});
async function drain(){for(let n=0;n<30;n++){const outcome=await account.deliverOne();if(outcome==='EMPTY')return;if(outcome==='RETRY')throw Error('Unexpected retry');}throw Error('Unbounded outbox');}
/** Pede o link e devolve o token enviado por e-mail (ou undefined quando nada foi enviado). */
async function linkFor(email:string){const before=mail.messages.length;const r=await requestHttp(email);expect(r.statusCode,r.body).toBe(202);await drain();return mail.messages.slice(before).findLast(m=>m.kind==='account-recovery'&&m.to===email)?.token;}
async function closedUser(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT'){const u=await user(role);const r=await close(u);expect(r.statusCode,r.body).toBe(200);await drain();return u;}
/** Desloca o inicio do encerramento (trigger de usuario desligado so nesta transacao de teste). */
async function ageClosure(userId:string,days:number){const c=await db.admin.connect();try{await c.query('BEGIN');await c.query('SET LOCAL session_replication_role=replica');await c.query("UPDATE auth_private.account_closures SET requested_at=now()-make_interval(days=>$2),recovery_deadline_at=now()-make_interval(days=>$2)+interval '30 days' WHERE user_id=$1",[userId,days]);await c.query('COMMIT');}finally{c.release();}}
const statusOf=async(id:string)=>(await db.admin.query('SELECT status FROM app.users WHERE id=$1',[id])).rows[0].status as string;
const sessionRows=async(id:string)=>(await db.admin.query('SELECT id,revoked_at FROM app.sessions WHERE user_id=$1 ORDER BY id',[id])).rows;
const validRequests=async(id:string)=>Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.account_recovery_requests WHERE user_id=$1 AND used_at IS NULL AND invalidated_at IS NULL AND expires_at>now()',[id])).rows[0].n);
const events=async(id:string)=>(await db.admin.query('SELECT event FROM auth_private.account_closure_events WHERE user_id=$1 ORDER BY occurred_at,event',[id])).rows.map(r=>r.event as string);
const stable=(h:Record<string,unknown>)=>Object.fromEntries(Object.entries(h).filter(([k])=>!['date','x-request-id','x-ratelimit-reset','retry-after'].includes(k)));
async function administrator(){const email=`admin-${v7()}@example.com`;const result=await provisionAdmin(db.migrator,crypto,{mode:'create',email,password:adminPassword,displayName:'Operacao'});return {...result,email,secret:new URL(result.otpauthUri).searchParams.get('secret')!};}
async function signedAdmin(){const a=await administrator(),r=await app.inject({method:'POST',url:'/api/v1/admin/auth/login',payload:{email:a.email,password:adminPassword,code:totp(a.secret,Math.floor(Date.now()/30000))}});expect(r.statusCode,r.body).toBe(200);const verified=await auth.authenticate('Bearer '+r.json().accessToken);return {...a,identity:verified.identity};}
async function invite(psych:User,email:string){const created=await care.invitations.create(psych.identity,email);expect(await care.mail.deliverOne()).toBe('DELIVERED');return {id:created.id,token:mail.messages.findLast(m=>m.kind==='invitation'&&m.to===email)!.token};}
async function linkVia(psych:User,patient:User){const inv=await invite(psych,patient.email),r=await app.inject({method:'POST',url:'/api/v1/invitations/accept',headers:{authorization:'Bearer '+patient.token},payload:{token:inv.token}});expect(r.statusCode,r.body).toBe(201);return r.json().id as string;}
const activeSlots=async(id:string)=>Number((await db.admin.query("SELECT count(*) AS n FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND status='ACTIVE'",[id])).rows[0].n);
async function clinical(){
 const psych=await user('PSYCHOLOGIST'),patient=await user();
 await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED') WHERE psychologist_id=$1",[psych.id]);
 const relationship=await linkVia(psych,patient);await care.relationships.setConsent(patient.identity,relationship,'ALL_HISTORY');
 const rec=await care.records.create(patient.identity,{contextTags:['WORK'],emotionId,intensity:3,occurredAt:new Date(Date.now()+1000).toISOString(),context:'REGISTRO-ANTES-DO-ENCERRAMENTO'});
 const item=await items.text(patient.identity,'ITEM-ANTES-DO-ENCERRAMENTO');
 const goal=await goals.create(psych.identity,patient.id,{title:'Objetivo combinado',measurement:'Minutos',unit:'minutos',baseline:0,target:15});
 await goals.status(patient.identity,goal.id,{status:'ACTIVE',expectedVersion:1});
 await db.admin.query("INSERT INTO app.care_goal_observations(id,goal_id,value_encrypted,checkin_date) VALUES($1,$2,'{}',CURRENT_DATE)",[v7(),goal.id]);
 return {psych,patient,relationship,rec,item,goal};
}
const snapshot=async(patientId:string)=>{const out:Record<string,unknown>={};
 for(const [name,sql] of Object.entries({
  records:'SELECT count(*)::int AS n,md5(coalesce(string_agg(t::text,\'|\' ORDER BY t.id),\'\')) AS h FROM app.emotional_records t WHERE t.patient_id=$1',
  items:'SELECT count(*)::int AS n,md5(coalesce(string_agg(t::text,\'|\' ORDER BY t.id),\'\')) AS h FROM app.session_items t WHERE t.patient_id=$1',
  goals:'SELECT count(*)::int AS n,md5(coalesce(string_agg(t::text,\'|\' ORDER BY t.id),\'\')) AS h FROM app.care_goals t WHERE t.patient_id=$1',
  checkins:'SELECT count(*)::int AS n,md5(coalesce(string_agg(t::text,\'|\' ORDER BY t.id),\'\')) AS h FROM app.care_goal_observations t JOIN app.care_goals g ON g.id=t.goal_id WHERE g.patient_id=$1'}))
  out[name]=(await db.admin.query(sql,[patientId])).rows[0];
 return out;};

describe.sequential('elegibilidade',()=>{
 it.each(['PATIENT','PSYCHOLOGIST'] as const)('%s encerrado dentro do prazo recupera a conta',async role=>{
  const u=await closedUser(role);expect(await statusOf(u.id)).toBe('BLOCKED');
  const deadline=(await db.admin.query('SELECT requested_at,recovery_deadline_at FROM auth_private.account_closures WHERE user_id=$1',[u.id])).rows[0];
  expect(deadline.recovery_deadline_at.getTime()-deadline.requested_at.getTime()).toBe(30*86400000);
  const token=await linkFor(u.email);expect(token).toBeTruthy();
  const r=await confirmHttp({token,currentPassword:u.password});expect(r.statusCode,r.body).toBe(204);expect(await statusOf(u.id)).toBe('ACTIVE');
 });
 it('com 31 dias do encerramento nao ha link e um link antigo deixa de valer',async()=>{
  const late=await closedUser();await ageClosure(late.id,31);expect(await linkFor(late.email)).toBeUndefined();
  const u=await closedUser(),token=await linkFor(u.email);expect(token).toBeTruthy();await ageClosure(u.id,31);
  const r=await confirmHttp({token,currentPassword:u.password});expect(r.statusCode).toBe(400);expect(await statusOf(u.id)).toBe('BLOCKED');
  const boundary=await closedUser();await ageClosure(boundary.id,29);expect(await linkFor(boundary.email)).toBeTruthy();
 });
 it('a restauracao e barrada pelo banco depois do prazo, mesmo por SQL direto',async()=>{
  const u=await closedUser();await ageClosure(u.id,31);
  await expect(db.migrator.query("UPDATE auth_private.account_closures SET status='RESTORED',restored_at=now() WHERE user_id=$1",[u.id])).rejects.toThrow(/recovery period/);
  await expect(db.migrator.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[u.id])).rejects.toThrow(/reviewed restoration/);
 });
 it('bloqueio administrativo sem encerramento previo nao permite recuperacao',async()=>{
  const a=await signedAdmin(),u=await user();await adminService.setStatus(a.identity,u.id,'BLOCKED');
  expect(await linkFor(u.email)).toBeUndefined();
 });
 it('bloqueio administrativo posterior ao encerramento nao permite recuperacao',async()=>{
  const a=await signedAdmin(),u=await closedUser(),token=await linkFor(u.email);expect(token).toBeTruthy();
  await adminService.setStatus(a.identity,u.id,'BLOCKED');
  expect(await linkFor(u.email)).toBeUndefined();
  const r=await confirmHttp({token,currentPassword:u.password});expect(r.statusCode).toBe(400);expect(await statusOf(u.id)).toBe('BLOCKED');
 });
 it('ADMIN e conta ativa nao sao elegiveis',async()=>{
  const a=await signedAdmin();await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[a.userId]);
  await db.admin.query("INSERT INTO auth_private.account_closures(user_id,requested_at,recovery_deadline_at) VALUES($1,now(),now()+interval '30 days')",[a.userId]);
  expect(await linkFor(a.email)).toBeUndefined();
  const active=await user();expect(await linkFor(active.email)).toBeUndefined();expect(await statusOf(active.id)).toBe('ACTIVE');
 });
 it('encerramentos anteriores a 0073 ficam com o prazo contado da data do encerramento',async()=>{
  const u=await closedUser(),ev=(await db.admin.query("SELECT occurred_at,recovery_deadline_at FROM auth_private.account_closure_events WHERE user_id=$1 AND event='CLOSED'",[u.id])).rows;
  expect(ev).toHaveLength(1);expect(ev[0].recovery_deadline_at.getTime()-ev[0].occurred_at.getTime()).toBe(30*86400000);
 });
});

describe.sequential('pedido',()=>{
 it('responde de forma identica (status, corpo e cabecalhos) nos cinco casos e envia e-mail apenas ao elegivel',async()=>{
  const a=await signedAdmin();
  const eligible=await closedUser(),active=await user(),late=await closedUser(),blocked=await closedUser();await ageClosure(late.id,40);await adminService.setStatus(a.identity,blocked.id,'BLOCKED');
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[a.userId]);
  const emails=[`ghost-${v7()}@example.com`,active.email,late.email,blocked.email,eligible.email,a.email];
  const responses=[];for(const email of emails)responses.push(await requestHttp(email));await drain();
  for(const r of responses){expect(r.statusCode,r.body).toBe(202);expect(r.json()).toEqual({status:'accepted'});expect(stable(r.headers)).toEqual(stable(responses[0]!.headers));}
  const sent=mail.messages.filter(m=>m.kind==='account-recovery');expect(sent.map(m=>m.to)).toEqual([eligible.email]);
 });
 it('guarda apenas o hash do token e nenhum dado sensivel no link nem na fila',async()=>{
  const u=await closedUser(),before=mail.messages.length;expect((await requestHttp(u.email)).statusCode).toBe(202);
  const queued=(await db.admin.query("SELECT payload_encrypted FROM auth_private.account_outbox WHERE user_id=$1 AND kind='account-recovery'",[u.id])).rows;expect(queued).toHaveLength(1);
  await drain();const message=mail.messages.slice(before).find(m=>m.kind==='account-recovery')!,token=message.token;
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);expect(JSON.stringify(queued)).not.toContain(token);expect(JSON.stringify(queued)).not.toContain(u.email);
  const rows=(await db.admin.query('SELECT * FROM auth_private.account_recovery_requests WHERE user_id=$1',[u.id])).rows;expect(rows).toHaveLength(1);
  expect(rows[0].token_hash).toBe(hashRefreshToken(token));expect(JSON.stringify(rows)).not.toContain(token);
  expect(rows[0].expires_at.getTime()-rows[0].created_at.getTime()).toBe(30*60*1000);
  const sentOutbox=(await db.admin.query("SELECT status,payload_encrypted FROM auth_private.account_outbox WHERE user_id=$1 AND kind='account-recovery'",[u.id])).rows[0];expect(sentOutbox).toEqual({status:'DELIVERED',payload_encrypted:null});
  const {renderEmail}=await import('../../src/infrastructure/email/templates.js');const rendered=renderEmail(message,'https://app.example.test');
  expect(rendered.text).toContain('https://app.example.test/recuperar-conta#token='+token);expect(rendered.text).not.toContain('?token=');expect(rendered.text).not.toContain(u.id);
 });
 it('um novo pedido invalida o link anterior ainda nao usado',async()=>{
  const u=await closedUser(),first=await linkFor(u.email);await db.admin.query('TRUNCATE auth_private.account_recovery_buckets');const second=await linkFor(u.email);
  expect(first).not.toBe(second);expect(await validRequests(u.id)).toBe(1);
  expect((await confirmHttp({token:first,currentPassword:u.password})).statusCode).toBe(400);expect(await statusOf(u.id)).toBe('BLOCKED');
  expect((await confirmHttp({token:second,currentPassword:u.password})).statusCode).toBe(204);
 });
 it('mesmo apos a entrega, um link antigo na fila nao e enviado',async()=>{
  const u=await closedUser();expect((await requestHttp(u.email)).statusCode).toBe(202);await db.admin.query('TRUNCATE auth_private.account_recovery_buckets');expect((await requestHttp(u.email)).statusCode).toBe(202);await drain();
  expect(mail.messages.filter(m=>m.kind==='account-recovery'&&m.to===u.email)).toHaveLength(1);
 });
 it('limita por e-mail (hash) sem alterar a resposta e por IP com 429',async()=>{
  const u=await closedUser();for(let n=0;n<7;n++){const r=await requestHttp(u.email);expect(r.statusCode).toBe(202);}
  expect(Number((await db.admin.query('SELECT count(*) AS n FROM auth_private.account_recovery_requests WHERE user_id=$1',[u.id])).rows[0].n)).toBe(5);
  const buckets=(await db.admin.query('SELECT email_hash FROM auth_private.account_recovery_buckets')).rows;expect(JSON.stringify(buckets)).not.toContain(u.email);
  const ip='10.200.0.9';let limited=0;for(let n=0;n<12;n++){const r=await requestHttp(`other-${v7()}@example.com`,ip);if(r.statusCode===429)limited++;else expect(r.statusCode).toBe(202);}expect(limited).toBeGreaterThan(0);
 });
});

describe.sequential('confirmacao',()=>{
 it('senha atual correta reativa; errada devolve 400 generico sem reativar e sem consumir o link',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;
  const bad=await confirmHttp({token,currentPassword:'definitivamente-errada'});expect(bad.statusCode).toBe(400);expect(bad.json().code).toBe('INVALID_ACCOUNT_RECOVERY');expect(await statusOf(u.id)).toBe('BLOCKED');
  const good=await confirmHttp({token,currentPassword:u.password});expect(good.statusCode,good.body).toBe(204);expect(good.body).toBe('');expect(await statusOf(u.id)).toBe('ACTIVE');
  expect((await auth.login(u.email,u.password)).accessToken).toBeTruthy();
 });
 it('cinco senhas erradas invalidam o link',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;for(let n=0;n<5;n++)expect((await confirmHttp({token,currentPassword:'errada-'+n})).statusCode).toBe(400);
  expect((await confirmHttp({token,currentPassword:u.password})).statusCode).toBe(400);expect(await statusOf(u.id)).toBe('BLOCKED');
  expect((await db.admin.query("SELECT count(*) AS n FROM app.audit_logs WHERE actor_user_id=$1 AND action='ACCOUNT_RECOVERY_FAILED'",[u.id])).rows[0].n).toBe('5');
 });
 it('nova senha valida reativa; entra com a nova e nao com a antiga; mesma politica e hash do cadastro',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!,fresh=randomBytes(18).toString('hex');
  const r=await confirmHttp({token,newPassword:fresh});expect(r.statusCode,r.body).toBe(204);await drain();
  expect((await auth.login(u.email,fresh)).accessToken).toBeTruthy();await expect(auth.login(u.email,u.password)).rejects.toMatchObject({statusCode:401});
  expect((await db.admin.query('SELECT password_hash FROM auth_private.credentials WHERE user_id=$1',[u.id])).rows[0].password_hash).toMatch(/^\$argon2id\$v=19\$m=65536,p=1,t=3\$/);
  const notice=mail.messages.findLast(m=>m.to===u.email&&m.kind.startsWith('account-restored'))!;expect(notice.kind).toBe('account-restored-password-reset');
 });
 it('senha atual: aviso de seguranca sem indicar redefinicao',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;expect((await confirmHttp({token,currentPassword:u.password})).statusCode).toBe(204);await drain();
  expect(mail.messages.findLast(m=>m.to===u.email&&m.kind.startsWith('account-restored'))!.kind).toBe('account-restored');
 });
 it('nova senha fraca viola a politica (400) e preserva o link',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;
  for(const weak of ['curta','12345678901','x'.repeat(129)]){expect((await confirmHttp({token,newPassword:weak})).statusCode).toBe(400);}
  expect(await statusOf(u.id)).toBe('BLOCKED');expect((await confirmHttp({token,newPassword:randomBytes(18).toString('hex')})).statusCode).toBe(204);
 });
 it('token expirado, reutilizado, adulterado, aleatorio ou de outra conta devolvem a mesma resposta 400',async()=>{
  const u=await closedUser(),other=await closedUser(),token=(await linkFor(u.email))!,otherToken=(await linkFor(other.email))!;
  const bodies=new Set<string>();const note=(r:Awaited<ReturnType<typeof confirmHttp>>)=>{expect(r.statusCode).toBe(400);bodies.add(JSON.stringify({code:r.json().code,keys:Object.keys(r.json())}));};
  note(await confirmHttp({token:token.slice(0,-1)+(token.endsWith('A')?'B':'A'),currentPassword:u.password}));
  note(await confirmHttp({token:randomBytes(32).toString('base64url'),currentPassword:u.password}));
  note(await confirmHttp({token,currentPassword:other.password}));
  note(await confirmHttp({token:otherToken,currentPassword:u.password}));
  await db.admin.query("UPDATE auth_private.account_recovery_requests SET expires_at=now()-interval '1 second',created_at=now()-interval '31 minutes' WHERE user_id=$1",[u.id]);
  note(await confirmHttp({token,currentPassword:u.password}));expect(await statusOf(u.id)).toBe('BLOCKED');
  expect((await confirmHttp({token:otherToken,currentPassword:other.password})).statusCode).toBe(204);note(await confirmHttp({token:otherToken,currentPassword:other.password}));
  expect(bodies.size).toBe(1);
 });
 it('exige exatamente um entre currentPassword e newPassword, sem campos extras',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;
  expect((await confirmHttp({token,currentPassword:u.password,newPassword:randomBytes(18).toString('hex')})).statusCode).toBe(400);
  expect((await confirmHttp({token})).statusCode).toBe(400);expect((await confirmHttp({token,currentPassword:u.password,userId:v7()})).statusCode).toBe(400);
  expect((await confirmHttp({currentPassword:u.password})).statusCode).toBe(400);expect(await statusOf(u.id)).toBe('BLOCKED');
 });
});

describe.sequential('apos a reativacao',()=>{
 it('reativa sem criar sessao, mantem sessoes antigas revogadas e nao restaura vinculos, consentimentos nem convites',async()=>{
  const f=await clinical();await invite(f.psych,v7()+'@example.com');
  const second=await auth.login(f.patient.email,f.patient.password);
  expect((await close(f.patient)).statusCode).toBe(200);const psychClosed=await close(f.psych);expect(psychClosed.statusCode,psychClosed.body).toBe(200);await drain();
  const sessionsPatient=await sessionRows(f.patient.id),sessionsPsych=await sessionRows(f.psych.id);
  const tp=(await linkFor(f.patient.email))!,ts=(await linkFor(f.psych.email))!;
  expect((await confirmHttp({token:tp,currentPassword:f.patient.password})).statusCode).toBe(204);expect((await confirmHttp({token:ts,newPassword:randomBytes(18).toString('hex')})).statusCode).toBe(204);
  expect(await statusOf(f.patient.id)).toBe('ACTIVE');expect(await statusOf(f.psych.id)).toBe('ACTIVE');
  for(const [id,before] of [[f.patient.id,sessionsPatient],[f.psych.id,sessionsPsych]] as const){const after=await sessionRows(id);expect(after).toEqual(before);expect(after.every(s=>s.revoked_at!==null)).toBe(true);}
  await expect(auth.authenticate('Bearer '+f.patient.token)).rejects.toMatchObject({statusCode:401});await expect(auth.authenticate('Bearer '+second.accessToken)).rejects.toMatchObject({statusCode:401});await expect(auth.refresh(second.refreshToken)).rejects.toMatchObject({statusCode:401});
  expect((await db.admin.query("SELECT status FROM app.psychologist_patient_relationships WHERE id=$1",[f.relationship])).rows[0].status).toBe('REVOKED');
  expect((await db.admin.query('SELECT count(*) AS n FROM app.consents WHERE relationship_id=$1 AND revoked_at IS NULL',[f.relationship])).rows[0].n).toBe('0');
  expect((await db.admin.query("SELECT count(*) AS n FROM app.invitations WHERE psychologist_id=$1 AND status='PENDING'",[f.psych.id])).rows[0].n).toBe('0');
  expect(await activeSlots(f.psych.id)).toBe(0);
 });
 it('a psicologa anterior nao le nada do paciente; novo convite e aceite restabelecem o acesso e respeitam o limite do plano',async()=>{
  const f=await clinical();expect((await close(f.patient)).statusCode).toBe(200);await drain();
  const token=(await linkFor(f.patient.email))!;expect((await confirmHttp({token,currentPassword:f.patient.password})).statusCode).toBe(204);
  const patient={...f.patient,...(await (async()=>{const pair=await auth.login(f.patient.email,f.patient.password),v=await auth.authenticate('Bearer '+pair.accessToken);return {token:pair.accessToken,identity:{...v.identity,sessionId:v.sessionId} as Identity};})())};
  const denied=async(p:Promise<unknown>)=>{const e=await p.then(()=>null,x=>x as {statusCode?:number});expect([403,404]).toContain(e?.statusCode);};
  await denied(care.records.shared(f.psych.identity,f.patient.id,{limit:30,offset:0}));await denied(items.shared(f.psych.identity,f.patient.id,30,0));
  expect((await care.records.get(patient.identity,f.rec.id)).id).toBe(f.rec.id);
  const lim=Number((await db.admin.query('SELECT billing_private.patient_limit($1) AS n',[f.psych.id])).rows[0].n);
  for(let n=0;n<lim;n++)await linkVia(f.psych,await user());
  await expect(care.invitations.create(f.psych.identity,patient.email)).rejects.toMatchObject({code:'PATIENT_LIMIT_REACHED'});
  await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=now() WHERE psychologist_id=$1 AND status='ACTIVE' AND patient_id<>$2",[f.psych.id,patient.id]);
  const rel=await linkVia(f.psych,patient);await care.relationships.setConsent(patient.identity,rel,'ALL_HISTORY');
  expect((await care.records.shared(f.psych.identity,f.patient.id,{limit:30,offset:0}) as {id:string}[]).map(r=>r.id)).toContain(f.rec.id);
 });
 it('nenhum dado clinico muda ao encerrar e recuperar (contagem e md5)',async()=>{
  const f=await clinical(),before=await snapshot(f.patient.id);expect((before.records as {n:number}).n).toBe(1);expect((before.checkins as {n:number}).n).toBe(1);
  expect((await close(f.patient)).statusCode).toBe(200);await drain();expect(await snapshot(f.patient.id)).toEqual(before);
  const token=(await linkFor(f.patient.email))!;expect((await confirmHttp({token,newPassword:randomBytes(18).toString('hex')})).statusCode).toBe(204);expect(await snapshot(f.patient.id)).toEqual(before);
 });
 it('novo encerramento depois da restauracao funciona, guarda os dois ciclos e permite nova recuperacao no novo prazo',async()=>{
  const u=await user(),firstClose=await close(u);expect(firstClose.statusCode).toBe(200);await drain();
  const t1=(await linkFor(u.email))!;expect((await confirmHttp({token:t1,currentPassword:u.password})).statusCode).toBe(204);
  const pair=await auth.login(u.email,u.password);const again=await close({...u,token:pair.accessToken});expect(again.statusCode,again.body).toBe(200);await drain();
  expect(await statusOf(u.id)).toBe('BLOCKED');expect(await events(u.id)).toEqual(['CLOSED','RESTORED','CLOSED']);
  const row=(await db.admin.query('SELECT status,restored_at,requested_at,recovery_deadline_at FROM auth_private.account_closures WHERE user_id=$1',[u.id])).rows[0];expect(row.status).toBe('DEACTIVATED');expect(row.restored_at).toBeNull();expect(row.recovery_deadline_at.getTime()-row.requested_at.getTime()).toBe(30*86400000);
  expect((await confirmHttp({token:t1,currentPassword:u.password})).statusCode).toBe(400);
  const t2=(await linkFor(u.email))!;expect(t2).not.toBe(t1);expect((await confirmHttp({token:t2,currentPassword:u.password})).statusCode).toBe(204);
  expect(await statusOf(u.id)).toBe('ACTIVE');expect(await events(u.id)).toEqual(['CLOSED','RESTORED','CLOSED','RESTORED']);
  await expect(db.migrator.query('UPDATE auth_private.account_closure_events SET occurred_at=now()')).rejects.toThrow(/insert-only/);await expect(db.migrator.query('DELETE FROM auth_private.account_closure_events')).rejects.toThrow(/insert-only/);
 });
 it('audita sem token, senha nem e-mail em claro',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!,fresh=randomBytes(18).toString('hex');
  expect((await confirmHttp({token,currentPassword:'senha-errada-qualquer'})).statusCode).toBe(400);expect((await confirmHttp({token,newPassword:fresh})).statusCode).toBe(204);await drain();
  const rows=(await db.admin.query("SELECT * FROM app.audit_logs WHERE actor_user_id=$1 AND action LIKE 'ACCOUNT_RE%'",[u.id])).rows;
  expect(rows.map(r=>r.action).sort()).toEqual(['ACCOUNT_RECOVERY_FAILED','ACCOUNT_RECOVERY_REQUESTED','ACCOUNT_RESTORED']);
  const text=JSON.stringify(rows);for(const secret of [token,fresh,u.password,'senha-errada-qualquer',u.email,hashRefreshToken(token)])expect(text).not.toContain(secret);
 });
 it('nao registra token, senha nem e-mail nos logs',async()=>{
  await app.close();app=await buildApp(loadConfig({NODE_ENV:'test',LOG_LEVEL:'debug',DATABASE_URL:'postgresql://localhost/acolira_test'}),{auth,admin:adminService,account,accountRecovery:recovery,care,sessionItems:items,goals,checkDatabase:async()=>{}});
  const written:string[]=[];const sink=(data:unknown)=>{written.push(String(data));};
  const spy=vi.spyOn(fs,'writeSync').mockImplementation(((_fd:number,data:unknown)=>{sink(data);return String(data).length;}) as typeof fs.writeSync);
  const asyncWrite=vi.spyOn(fs,'write').mockImplementation(((_fd:number,data:unknown,...rest:unknown[])=>{sink(data);const cb=rest.findLast(x=>typeof x==='function') as ((e:null,n:number)=>void)|undefined;cb?.(null,String(data).length);}) as unknown as typeof fs.write);
  const out=vi.spyOn(process.stdout,'write').mockImplementation(((data:unknown)=>{sink(data);return true;}) as typeof process.stdout.write);
  try{
   const u=await closedUser(),token=(await linkFor(u.email))!;await confirmHttp({token,currentPassword:'senha-errada-qualquer'});await confirmHttp({token,newPassword:'curta'});await confirmHttp({token,newPassword:logProbePassword});
   const log=written.join('\n');expect(log).toContain('/api/v1/account-recovery/confirm');for(const secret of [token,u.password,'senha-errada-qualquer',logProbePassword,u.email])expect(log).not.toContain(secret);
  }finally{spy.mockRestore();asyncWrite.mockRestore();out.mockRestore();}
 });
});

describe.sequential('concorrencia',()=>{
 it('duas confirmacoes simultaneas com o mesmo token: so uma vence',async()=>{
  const u=await closedUser(),token=(await linkFor(u.email))!;
  const results=await Promise.all([confirmHttp({token,currentPassword:u.password}),confirmHttp({token,currentPassword:u.password}),confirmHttp({token,newPassword:randomBytes(18).toString('hex')})]);
  expect(results.filter(r=>r.statusCode===204)).toHaveLength(1);expect(results.filter(r=>r.statusCode===400)).toHaveLength(2);
  expect(await statusOf(u.id)).toBe('ACTIVE');expect(await events(u.id)).toEqual(['CLOSED','RESTORED']);
 });
 it('dois pedidos simultaneos: so o ultimo token vale',async()=>{
  const u=await closedUser();const [a,b]=await Promise.all([requestHttp(u.email),requestHttp(u.email)]);expect([a.statusCode,b.statusCode]).toEqual([202,202]);await drain();
  expect(await validRequests(u.id)).toBe(1);const sent=mail.messages.filter(m=>m.kind==='account-recovery'&&m.to===u.email);expect(sent).toHaveLength(1);
  const valid=(await db.admin.query('SELECT token_hash FROM auth_private.account_recovery_requests WHERE user_id=$1 AND invalidated_at IS NULL',[u.id])).rows;expect(valid.map(r=>r.token_hash)).toEqual([hashRefreshToken(sent[0]!.token)]);
  expect((await confirmHttp({token:sent[0]!.token,currentPassword:u.password})).statusCode).toBe(204);
 });
 it('pedido e confirmacao concorrentes nao deixam estado inconsistente',async()=>{
  for(let round=0;round<4;round++){
   const u=await closedUser(),token=(await linkFor(u.email))!;await db.admin.query('TRUNCATE auth_private.account_recovery_buckets');
   const [req,conf]=await Promise.all([requestHttp(u.email),confirmHttp({token,currentPassword:u.password})]);expect(req.statusCode).toBe(202);await drain();
   const status=await statusOf(u.id),valid=await validRequests(u.id);
   if(conf.statusCode===204){expect(status).toBe('ACTIVE');expect(valid).toBe(0);}
   else{expect(conf.statusCode).toBe(400);expect(status).toBe('BLOCKED');expect(valid).toBe(1);}
   expect((await db.admin.query("SELECT count(*) AS n FROM auth_private.account_outbox WHERE user_id=$1 AND kind='account-recovery' AND status='PENDING'",[u.id])).rows[0].n).toBe('0');
  }
 });
});

describe.sequential('limite de tentativas na confirmacao',()=>{
 it('responde 429 apos repetidas tentativas do mesmo IP',async()=>{
  const ip='10.201.0.9';let limited=0;for(let n=0;n<12;n++){const r=await confirmHttp({token:randomBytes(32).toString('base64url'),currentPassword:'x'},ip);if(r.statusCode===429)limited++;else expect(r.statusCode).toBe(400);}expect(limited).toBeGreaterThan(0);
 });
});

describe.sequential('migration 0073: rollback e reaplicacao',()=>{
 it('reverte ao estado anterior preservando encerramentos vigentes e reaplica com seguranca',async()=>{
  const open=await closedUser(),restored=await closedUser();await confirmHttp({token:(await linkFor(restored.email))!,currentPassword:restored.password});
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
  const removed=await rollbackThroughMigration(db.migrator,'0073_account_recovery.up.sql');expect(removed).toEqual(['0073_account_recovery.up.sql','0074_account_reactivation_holds.up.sql','0075_admin_plan_grants.up.sql','0076_care_goal_lookup_by_id.up.sql','0077_registration_identity.up.sql']);
  await assertDatabaseSecurityInvariants(db.runtime);await expect(assertDatabaseSecurity(db.runtime)).rejects.toThrow('Unsafe database security configuration');
  expect((await db.admin.query("SELECT to_regclass('auth_private.account_recovery_requests') AS a,to_regclass('auth_private.account_closure_events') AS b,to_regclass('auth_private.account_recovery_buckets') AS c")).rows[0]).toEqual({a:null,b:null,c:null});
  expect((await db.admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='auth_private' AND table_name='account_closures' ORDER BY ordinal_position")).rows.map(r=>r.column_name)).toEqual(['user_id','requested_at','status']);
  expect((await db.admin.query('SELECT user_id,status FROM auth_private.account_closures WHERE user_id IN ($1,$2)',[open.id,restored.id])).rows).toEqual([{user_id:open.id,status:'DEACTIVATED'}]);
  expect(await statusOf(open.id)).toBe('BLOCKED');expect(await statusOf(restored.id)).toBe('ACTIVE');
  await expect(db.migrator.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1",[open.id])).rejects.toThrow(/reviewed restoration/);
  // close_account antigo segue funcionando: a conta restaurada pode ser encerrada de novo (agora sem registro previo).
  const pair=await auth.login(restored.email,restored.password);expect((await close({...restored,token:pair.accessToken})).statusCode).toBe(200);
  await db.admin.query('TRUNCATE auth_private.account_closures');
  await migrate(db.migrator,migrationDirectory,'up');
  await assertDatabaseSecurity(db.runtime);await assertDatabaseSecurityInvariants(db.runtime);
  expect((await db.admin.query("SELECT conname FROM pg_constraint WHERE conrelid='auth_private.account_closures'::regclass AND contype='c' ORDER BY conname")).rows.map(r=>r.conname)).toEqual(expect.arrayContaining(['account_closures_status_check','account_closures_restoration_check','account_closures_deadline_check']));
 });
});
