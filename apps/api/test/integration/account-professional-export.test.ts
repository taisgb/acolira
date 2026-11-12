import {randomBytes} from 'node:crypto';
import sharp from 'sharp';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {FeedbackService} from '../../src/modules/feedback/service.js';
import {AccountService} from '../../src/modules/account/service.js';
import {GoalService} from '../../src/modules/goals/service.js';
import {createCareServices} from '../../src/modules/care/services.js';
import {SessionItemService} from '../../src/modules/session-items/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {withIdentity} from '../../src/infrastructure/database/transaction.js';
import type {EmailDelivery,EmailMessage} from '../../src/infrastructure/email/service.js';
import type {Identity} from '../../src/security/authentication.js';
import {wav} from '../helpers/audio.js';

const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
class Mail implements EmailDelivery {sent:EmailMessage[]=[];async send(m:EmailMessage){this.sent.push(m);}}
const PATIENT_ZONE='Pacific/Kiritimati';
type User={id:string;email:string;name:string;password:string;token:string;refreshToken:string;identity:Identity};
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,account:AccountService,care:ReturnType<typeof createCareServices>,items:SessionItemService,goals:GoalService,feedback:FeedbackService,app:Awaited<ReturnType<typeof buildApp>>;
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);const mail=new Mail();account=new AccountService(db.runtime,auth,crypto,mail);care=createCareServices(db.runtime,config,crypto,mail);items=new SessionItemService(db.runtime,crypto,{put:async()=>{},remove:async()=>{},download:async()=>'https://private.example/temporary'});goals=new GoalService(db.runtime,crypto);feedback=new FeedbackService(db.runtime,crypto);});
beforeEach(async()=>{app=await buildApp(config,{auth,account,care,sessionItems:items,goals,checkDatabase:async()=>{}});});
afterEach(async()=>{await app.close();});
afterAll(async()=>{await db.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST',name:string):Promise<User>{
 const email=`${name.toLowerCase().replace(/\W+/g,'.')}.${v7()}@example.com`,password=randomBytes(24).toString('hex');
 await auth.register({email,password,role,displayName:name});
 const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);
 await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1',[verified.identity.userId]);
 return {id:verified.identity.userId,email,name,password,token:pair.accessToken,refreshToken:pair.refreshToken,identity:{...verified.identity,sessionId:verified.sessionId}};
}
const exportOf=(u:User,password=u.password)=>app.inject({method:'POST',url:'/api/v1/me/data-export',headers:{authorization:'Bearer '+u.token},payload:{currentPassword:password}});
const image=()=>sharp({create:{width:64,height:64,channels:3,background:'#778899'}}).png().toBuffer();
async function link(psych:User,patient:User){const id=v7();await db.admin.query("INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES($1,$2,$3,'ACTIVE','2020-01-01','2020-01-01')",[id,psych.id,patient.id]);return id;}
async function plan(psych:User){await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='PROFESSIONAL'),status='ACTIVE',amount=8990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1",[psych.id]);}
/** Paciente com dados em todas as superfícies clínicas e pessoais. */
async function fullPatient(psych:User,name:string){
 const p=await user('PATIENT',name),relationship=await link(psych,p);
 await db.admin.query("UPDATE app.users SET time_zone=$2,time_zone_source='DEVICE' WHERE id=$1",[p.id,PATIENT_ZONE]);
 const record=await care.records.create(p.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,occurredAt:new Date().toISOString(),context:`CONTEXTO CLINICO ${name}`});
 const text=await items.text(p.identity,`TEXTO DE SESSAO ${name}`),audio=await items.audio(p.identity,wav(1));
 const goal=await goals.create(psych.identity,p.id,{title:`META SECRETA ${name}`,measurement:'Minutos',unit:'minutos',baseline:0,target:15});
 await account.updatePatientDetails(p.identity,{firstName:`Primeiro${name.replace(/\W/g,'')}`,lastName:`Ultimo${name.replace(/\W/g,'')}`,pronouns:null,pronounsCustom:null});
 await account.putPatientPhoto(p.identity,await image());
 const invitationEmail=`convite.${v7()}@example.com`;
 await db.admin.query("INSERT INTO app.invitations(id,psychologist_id,email,token_hash,status,expires_at) VALUES($1,$2,$3,$4,'PENDING',now()+interval '7 days')",[v7(),psych.id,invitationEmail,randomBytes(32).toString('hex')]);
 return {p,relationship,record,text,audio,goal,invitationEmail,secrets:[p.id,p.email,p.name,`Primeiro${name.replace(/\W/g,'')}`,`Ultimo${name.replace(/\W/g,'')}`,relationship,record.id,text.id,audio.id,goal.id,`CONTEXTO CLINICO ${name}`,`TEXTO DE SESSAO ${name}`,`META SECRETA ${name}`,invitationEmail,PATIENT_ZONE]};
}
/** Psicóloga com espaço, logo, foto, plano, pagamento, push, feedback e sessão extra. */
async function fullPsychologist(name:string){
 const psych=await user('PSYCHOLOGIST',name);await plan(psych);
 await db.admin.query("UPDATE app.psychologist_profiles SET space_enabled=true,space_name=$2,welcome_message=$3,accent_theme='TEAL',professional_registration=$4,show_crp=true,public_bio=$5,patient_guidance=$6,logo_bytes=$7,logo_content_type='image/png',branding_updated_at=now() WHERE user_id=$1",[psych.id,`Espaco ${name}`,`Boas-vindas ${name}`,`CRP-${name.length}/12345`,`Bio ${name}`,`Orientacao ${name}`,await image()]);
 await db.admin.query("INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES($1,$2)",[psych.id,`slug-${name.toLowerCase()}`]);
 await account.putProfessionalPhoto(psych.identity,await image());
 const client=await db.admin.connect();try{
  const checkout=v7();await client.query('SET session_replication_role=replica');
  await client.query("INSERT INTO app.billing_events(psychologist_id,checkout_id,provider,provider_payment_id,status,amount,currency,period_start,period_end,provider_updated_at) VALUES($1,$2,'mercadopago',$3,'APPROVED',8990,'BRL',now(),now()+interval '30 days',now())",[psych.id,checkout,`PAGAMENTO-SECRETO-${name}`]);
 }finally{await client.query('SET session_replication_role=origin');client.release();}
 await db.admin.query("INSERT INTO auth_private.push_devices(id,user_id,session_id,installation_id,platform,provider,token_hash,token_encrypted,app_version) VALUES($1,$2,$3,$4,'ANDROID','EXPO',$5,'{\"wrapped\":\"TOKEN-PUSH-SECRETO\"}','1.4.0')",[v7(),psych.id,psych.identity.sessionId,v7(),randomBytes(32).toString('hex')]);
 await auth.login(psych.email,psych.password);
 const report=await feedback.submit(psych.identity,{category:'SUGGESTION',message:`RELATO ${name}`,contactAllowed:true});
 return {psych,report};
}

describe.sequential('exportação dos próprios dados pela psicóloga',()=>{
 it('exporta as seções próprias, sem pacientes, com os mesmos cabeçalhos protegidos',async()=>{
  const {psych,report}=await fullPsychologist('Helena'),p1=await fullPatient(psych,'Paciente Um'),p2=await fullPatient(psych,'Paciente Dois');
  await db.admin.query("UPDATE app.invitations SET status='CANCELED' WHERE email=$1",[p2.invitationEmail]);
  const r=await exportOf(psych);expect(r.statusCode,r.body).toBe(200);
  expect(r.headers['cache-control']).toBe('private, no-store');expect(r.headers['content-disposition']).toContain('acolira-meus-dados.json');
  const data=r.json();
  expect(data).toMatchObject({subjectRole:'PSYCHOLOGIST',schemaVersion:1,scope:{patientDataIncluded:false}});
  expect(data.account).toMatchObject({id:psych.id,email:psych.email,display_name:'Helena',role:'PSYCHOLOGIST'});
  expect(data.professionalProfile).toMatchObject({user_id:psych.id,professional_registration:'CRP-6/12345',space_name:'Espaco Helena',accent_theme:'TEAL',public_bio:'Bio Helena',patient_guidance:'Orientacao Helena'});
  expect(data.professionalSpace.slug).toMatchObject({slug:'slug-helena',status:'ACTIVE'});
  expect(data.subscription).toMatchObject({plan_code:'PROFESSIONAL',status:'ACTIVE',billing_cycle:'MONTHLY',amount:8990});
  expect(data.billingEvents).toEqual([expect.objectContaining({provider:'mercadopago',status:'APPROVED',amount:8990})]);
  expect(data.accountEvents.map((e:{action:string})=>e.action)).toEqual(expect.arrayContaining(['USER_REGISTERED','LOGIN_SUCCEEDED']));
  expect(data.notificationPreferences.map((n:{kind:string})=>n.kind).sort()).toEqual(['ACTIVITY_COMPLETED','GOAL_CHECKIN','LINK_ACCEPTED']);
  expect(data.pushDevices).toEqual([expect.objectContaining({platform:'ANDROID',provider:'EXPO',app_version:'1.4.0',revoked_at:null})]);
  expect(data.sessions.length).toBeGreaterThanOrEqual(2);expect(data.sessions.filter((s:{current:boolean})=>s.current)).toHaveLength(1);
  expect(data.productFeedback).toEqual([expect.objectContaining({id:report.id,message:'RELATO Helena'})]);
  expect(data.media).toMatchObject({included:'METADATA_ONLY',requiresActiveAuthentication:true,
   photo:{available:true,contentType:'image/webp',downloadEndpoint:'/api/v1/me/professional-photo',downloadMethod:'GET',version:1},
   logo:{available:true,contentType:'image/png',downloadEndpoint:'/api/v1/me/professional-space/logo',downloadMethod:'GET'}});
  expect(data.media.photo.sizeBytes).toBeGreaterThan(0);expect(data.media.logo.sizeBytes).toBeGreaterThan(0);
  // Vínculos: contagens e datas/estado, sem patient_id nem id do vínculo (índice ordinal local).
  expect(data.relationships.total).toBe(2);expect(data.relationships.byStatus).toEqual({ACTIVE:2});
  expect(data.relationships.items.map((i:{ordinal:number})=>i.ordinal)).toEqual([1,2]);
  for(const item of data.relationships.items)expect(Object.keys(item).sort()).toEqual(['created_at','ended_at','ordinal','started_at','status','updated_at']);
  expect(data.invitations).toEqual({total:2,byStatus:{CANCELED:1,PENDING:1}});
  // Nenhum dado dos pacientes vinculados no JSON bruto.
  for(const secret of [...p1.secrets,...p2.secrets])expect(r.body,secret).not.toContain(secret);
  for(const key of ['emotionalRecords','sessionItems','careGoals','assignments','toolSessions','answers','patientPersonalDetails','consents'])expect(data).not.toHaveProperty(key);
  expect((await db.admin.query("SELECT id FROM app.audit_logs WHERE actor_user_id=$1 AND action='PERSONAL_DATA_EXPORTED'",[psych.id])).rowCount).toBe(1);
 });
 it('não inclui tokens, segredos de pagamento, bytes de mídia nem chaves de armazenamento',async()=>{
  const {psych}=await fullPsychologist('Marta'),r=await exportOf(psych);expect(r.statusCode,r.body).toBe(200);
  const stored=(await db.admin.query('SELECT token_hash FROM auth_private.push_devices WHERE user_id=$1',[psych.id])).rows[0].token_hash;
  const refresh=(await db.admin.query('SELECT token_hash FROM auth_private.refresh_tokens t JOIN app.sessions s ON s.id=t.session_id WHERE s.user_id=$1',[psych.id])).rows.map(x=>x.token_hash);
  for(const forbidden of [stored,...refresh,psych.token,psych.refreshToken,'TOKEN-PUSH-SECRETO','token_hash','token_encrypted','installation_id','PAGAMENTO-SECRETO','provider_payment_id','checkout','current_checkout_id','payment_provider','password_hash','logo_bytes','image_bytes','audio_storage_key','message_encrypted','user_id":"'+v7(),'metadata_safe'])expect(r.body,forbidden).not.toContain(forbidden);
  // Nenhum campo binário serializado (Buffer) em lugar algum.
  expect(r.body).not.toContain('"type":"Buffer"');expect(r.body).not.toContain('RIFF');expect(r.body).not.toContain('PNG');
 });
 it('isola psicólogas entre si e o productFeedback contém só os relatos próprios',async()=>{
  const a=await fullPsychologist('Alice'),b=await fullPsychologist('Beatriz'),pb=await fullPatient(b.psych,'Paciente Da Beatriz');
  const second=await feedback.submit(a.psych.identity,{category:'BUG',message:'SEGUNDO RELATO Alice',contactAllowed:false});
  const ra=await exportOf(a.psych);expect(ra.statusCode,ra.body).toBe(200);const da=ra.json();
  expect(da.productFeedback.map((f:{id:string})=>f.id)).toEqual([a.report.id,second.id]);
  for(const foreign of [b.psych.id,b.psych.email,'Beatriz','RELATO Beatriz','slug-beatriz','Espaco Beatriz','CRP-8/12345',b.report.id,...pb.secrets])expect(ra.body,foreign).not.toContain(foreign);
  expect(da.relationships.total).toBe(0);expect(da.invitations.total).toBe(0);
  const rb=await exportOf(b.psych);expect(rb.statusCode).toBe(200);expect(rb.body).not.toContain('Alice');expect(rb.body).not.toContain(a.psych.id);expect(rb.json().relationships.total).toBe(1);
 });
 it('exige senha atual, aplica limite de 2 por hora e mantém ADMIN fora (ver account.test.ts)',async()=>{
  const {psych}=await fullPsychologist('Carla');
  expect((await exportOf(psych)).statusCode).toBe(200);expect((await exportOf(psych)).statusCode).toBe(200);
  const limited=await exportOf(psych);expect(limited.statusCode).toBe(429);expect(limited.body).not.toContain(psych.email);
  const other=await fullPsychologist('Clara');
  expect((await exportOf(other.psych,'senha-incorreta')).statusCode).toBe(401);
  expect((await db.admin.query("SELECT 1 FROM app.audit_logs WHERE actor_user_id=$1 AND action='PERSONAL_DATA_EXPORTED'",[other.psych.id])).rowCount).toBe(0);
  expect((await app.inject({method:'POST',url:'/api/v1/me/data-export',headers:{authorization:'Bearer '+other.psych.token},payload:{currentPassword:other.psych.password,psychologistId:v7()}})).statusCode).toBe(400);
 });
 it('não permite a conta bloqueada ou o paciente usar as leituras exclusivas da psicóloga',async()=>{
  const {psych}=await fullPsychologist('Diana'),patient=await user('PATIENT','Paciente Solo');
  const read=(who:User,sql:string)=>withIdentity(db.runtime,who.identity,async c=>(await c.query(sql)).rowCount);
  for(const sql of ['SELECT * FROM auth_api.export_own_push_devices()','SELECT * FROM auth_api.export_own_account_events()'])expect(await read(patient,sql)).toBe(0);
  expect(await read(psych,'SELECT * FROM auth_api.export_own_push_devices()')).toBe(1);
  expect(await read(patient,'SELECT * FROM care_api.export_own_photo_metadata()')).toBe(0);expect(await read(psych,'SELECT * FROM care_api.export_own_photo_metadata()')).toBe(1);
  // Lista fechada de ações: nada que referencie paciente.
  await db.admin.query("INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES($1,'CARE_GOALS_READ','user',$2),($1,'RELATIONSHIP_CREATED','relationship',$2)",[psych.id,patient.id]);
  const events=await withIdentity(db.runtime,psych.identity,async c=>(await c.query<{action:string}>('SELECT action FROM auth_api.export_own_account_events()')).rows.map(x=>x.action));
  expect(events).not.toContain('CARE_GOALS_READ');expect(events).not.toContain('RELATIONSHIP_CREATED');
  for(const fn of ['care_api.export_own_photo_metadata()','auth_api.export_own_push_devices()','auth_api.export_own_account_events()'])expect((await db.admin.query("SELECT has_function_privilege('public',$1,'EXECUTE') AS p,has_function_privilege('acolira_app',$1,'EXECUTE') AS a,prosecdef,proconfig FROM pg_proc WHERE oid=$1::regprocedure",[fn])).rows[0]).toMatchObject({p:false,a:true,prosecdef:true,proconfig:['search_path=pg_catalog']});
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[psych.id]);
  expect(await read(psych,'SELECT * FROM auth_api.export_own_push_devices()')).toBe(0);expect((await exportOf(psych)).statusCode).toBe(401);
 });
});

describe.sequential('exportação do paciente: foto e mídia',()=>{
 it('inclui metadados da foto e dos áudios com o endpoint autenticado, sem bytes, e mantém o conteúdo anterior',async()=>{
  const psych=await user('PSYCHOLOGIST','Elisa');await plan(psych);const f=await fullPatient(psych,'Paciente Foto');
  const deleted=await items.audio(f.p.identity,wav(1));await items.remove(f.p.identity,deleted.id,{expectedVersion:deleted.version});
  const r=await exportOf(f.p);expect(r.statusCode,r.body).toBe(200);const data=r.json();
  expect(data.subjectRole).toBe('PATIENT');
  expect(data.emotionalRecords.map((v:{id:string})=>v.id)).toEqual([f.record.id]);expect(data.careGoals).toBeDefined();expect(data.patientPersonalDetails).toBeTruthy();
  expect(data.media).toMatchObject({included:'METADATA_ONLY',downloadEndpoint:'/api/v1/session-items/:id/audio-url',downloadMethod:'POST',requiresActiveAuthentication:true,
   photo:{available:true,version:1,contentType:'image/webp',downloadEndpoint:'/api/v1/me/patient-photo',downloadMethod:'GET'}});
  expect(data.media.photo.sizeBytes).toBeGreaterThan(0);expect(typeof data.media.photo.updatedAt).toBe('string');
  expect(data.media.audio).toEqual(expect.arrayContaining([expect.objectContaining({id:f.audio.id,durationSeconds:1,downloadAvailable:true,deletedAt:null}),expect.objectContaining({id:deleted.id,downloadAvailable:false,deletedAt:expect.any(String)})]));
  expect(data.media.audio.every((a:{sizeBytes:number})=>a.sizeBytes>0)).toBe(true);
  for(const forbidden of ['image_bytes','RIFF','WEBP','"type":"Buffer"','audio_storage_key','session-audio/'])expect(r.body,forbidden).not.toContain(forbidden);
  // O endpoint informado funciona para o próprio titular.
  expect(await items.download(f.p.identity,f.audio.id)).toEqual({url:expect.any(String),expiresIn:60});
  const photo=await app.inject({method:'GET',url:'/api/v1/me/patient-photo',headers:{authorization:'Bearer '+f.p.token}});expect(photo.statusCode).toBe(200);expect(photo.headers['content-type']).toContain('image/webp');
  // Sem foto: available=false.
  const bare=await user('PATIENT','Sem Foto');expect((await exportOf(bare)).json().media.photo).toEqual({available:false});
  // Outro paciente não vê a foto alheia nos metadados.
  const other=await exportOf(bare);expect(other.body).not.toContain(f.p.id);
 });
});

describe.sequential('fuso do próprio titular na exportação',()=>{
 const setZone=(u:User,zone:string|null,source:string|null)=>db.admin.query('UPDATE app.users SET time_zone=$2,time_zone_source=$3 WHERE id=$1',[u.id,zone,source]);
 it.each([['PSYCHOLOGIST','Asia/Tokyo','MANUAL'],['PSYCHOLOGIST','America/Manaus','DEVICE'],['PATIENT','Pacific/Auckland','MANUAL'],['PATIENT','Europe/Lisbon','DEVICE']] as const)('%s com fuso %s (%s) recebe o valor armazenado',async(role,zone,source)=>{
  const u=await user(role,'Titular');await setZone(u,zone,source);
  const r=await exportOf(u);expect(r.statusCode,r.body).toBe(200);
  expect(r.json().account).toMatchObject({id:u.id,timeZone:zone,timeZoneSource:source});
 });
 it.each(['PSYCHOLOGIST','PATIENT'] as const)('%s sem fuso definido recebe nulos',async role=>{
  const u=await user(role,'Sem fuso'),r=await exportOf(u);expect(r.statusCode,r.body).toBe(200);
  expect(r.json().account).toMatchObject({timeZone:null,timeZoneSource:null});
 });
 it('paciente: registros emocionais exportam o fuso e a data local do próprio registro; psicóloga não recebe o fuso do paciente',async()=>{
  const psych=await user('PSYCHOLOGIST','Helena Fuso'),p=await user('PATIENT','Paciente Fuso');await link(psych,p);
  await setZone(p,'Pacific/Kiritimati','MANUAL');await setZone(psych,'America/Sao_Paulo','MANUAL');
  const rec=await care.records.create(p.identity,{contextTags:['OTHER'],emotionId:'01996c00-0000-7000-8000-000000000001',intensity:3,occurredAt:new Date().toISOString()});
  const stored=(await db.admin.query('SELECT time_zone,local_date::text AS d FROM app.emotional_records WHERE id=$1',[rec.id])).rows[0];
  expect(stored.d).toBeTruthy();
  const pr=(await exportOf(p)).json();
  expect(pr.emotionalRecords.find((x:{id:string})=>x.id===rec.id)).toMatchObject({timeZone:stored.time_zone,localDate:stored.d});
  const body=(await exportOf(psych)).body;
  expect(body).not.toContain('Pacific/Kiritimati');expect(JSON.parse(body).account).toMatchObject({timeZone:'America/Sao_Paulo',timeZoneSource:'MANUAL'});
 });
});
