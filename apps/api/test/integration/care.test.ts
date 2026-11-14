import { SessionItemService } from '../../src/modules/session-items/service.js';
import { randomBytes } from 'node:crypto';
import { afterAll,afterEach,beforeAll,beforeEach,describe,expect,it } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices,type CareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import type { EmailDelivery,EmailMessage } from '../../src/infrastructure/email/service.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { createTestDatabase } from './helpers/database.js';
import { hashRefreshToken,TokenService } from '../../src/modules/auth/tokens.js';
import type { Identity } from '../../src/security/authentication.js';
type HTTPMethods='GET'|'POST'|'PUT'|'PATCH'|'DELETE';

class TestMail implements EmailDelivery {
  messages:EmailMessage[]=[];fail=false;
  async send(message:EmailMessage) {if(this.fail)throw new Error('smtp internal details');this.messages.push(message);}
  latest(email:string,kind:EmailMessage['kind']) {return this.messages.filter(m=>m.to===email && m.kind===kind).at(-1)!.token;}
}
const mail=new TestMail();
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
const config=loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,care:CareServices,sessionItems:SessionItemService,app:Awaited<ReturnType<typeof buildApp>>;
type User={id:string;email:string;identity:Identity;accessToken:string};
beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);care=createCareServices(db.runtime,config,crypto,mail);sessionItems=new SessionItemService(db.runtime,crypto,null);});
beforeEach(async()=>{await db.admin.query('TRUNCATE care_private.mail_outbox');mail.messages=[];mail.fail=false;app=await buildApp(config,{auth,care,sessionItems,checkDatabase:async()=>{}});});
afterEach(async()=>{await app?.close();});
afterAll(async()=>{await db?.close();});
async function user(role:'PATIENT'|'PSYCHOLOGIST'='PATIENT',verified=true):Promise<User> {
  const email=`${v7()}@example.com`,password=randomBytes(24).toString('hex');
  await auth.register({email,password,role,displayName:'Pessoa'});const pair=await auth.login(email,password);
  const id=(await db.admin.query('SELECT id FROM app.users WHERE email=$1',[email])).rows[0].id as string;
  const value={id,email,identity:{userId:id,role},accessToken:pair.accessToken};
  if(verified){await care.verification.request(value.identity);await care.mail.deliverOne();await care.verification.confirm(value.identity,mail.latest(email,'verify-email'));}
  return value;
}
const request=(who:User,method:HTTPMethods,url:string,payload?:object)=>app.inject({method,url,headers:{authorization:`Bearer ${who.accessToken}`},...(payload?{payload}:{})});
async function invite(psych:User,patient:User) {const r=await request(psych,'POST','/api/v1/invitations',{email:patient.email});expect(r.statusCode,r.body).toBe(201);await care.mail.deliverOne();return {id:r.json().id as string,token:mail.latest(patient.email,'invitation')};}
async function link(psych:User,patient:User) {const invitation=await invite(psych,patient);const r=await request(patient,'POST','/api/v1/invitations/accept',{token:invitation.token});expect(r.statusCode,r.body).toBe(201);return r.json().id as string;}
const shared=(psych:User,patient:User,id?:string)=>request(psych,'GET',`/api/v1/psychologist/patients/${patient.id}/emotional-records${id?`/${id}`:''}`);
const emotionId='01996c00-0000-7000-8000-000000000001';
async function record(patient:User,occurredAt=new Date(Date.now()+1000).toISOString()) {const r=await request(patient,'POST','/api/v1/emotional-records',{emotionId,intensity:3,occurredAt,context:'PRIVATE-CONTEXT-TEST',contextTags:['WORK']});expect(r.statusCode,r.body).toBe(201);return r.json() as {id:string;context:string;occurredAt:string};}

describe.sequential('care domain isolation with real PostgreSQL',()=>{
  it('requires 1–4 shared categories for new records and rejects opting out',async()=>{
    const p=await user();
    const base={emotionId,intensity:3,occurredAt:new Date().toISOString(),context:'Contexto compartilhado'};
    for (const payload of [base,{...base,contextTags:[]},{...base,contextTags:['WORK','FAMILY','SLEEP','STUDY','OTHER']},{...base,contextTags:['WORK'],contextAnalysisAllowed:false}]) {
      expect((await request(p,'POST','/api/v1/emotional-records',payload)).statusCode).toBe(400);
    }
    const created=await request(p,'POST','/api/v1/emotional-records',{...base,contextTags:['WORK']});
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({contextTags:['WORK'],contextAnalysisAllowed:true,context:'Contexto compartilhado'});
    expect((await request(p,'PATCH',`/api/v1/emotional-records/${created.json().id}`,{expectedVersion:created.json().version,contextAnalysisAllowed:false})).statusCode).toBe(400);
    await expect(db.admin.query('INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at) VALUES($1,$2,$3,3,now())',[v7(),p.id,emotionId])).rejects.toMatchObject({code:'23514',constraint:'record_context_required'});
  });
  it('rejects unauthenticated calls to every declared private route before parsing input',async()=>{

    const publicPaths=new Set(['/api/v1/auth/register-invitation','/api/v1/invitations/resolve','/api/v1/health/live','/api/v1/health/ready','/api/v1/auth/register','/api/v1/auth/login','/api/v1/auth/refresh','/api/v1/auth/password-recovery/request','/api/v1/auth/password-recovery/confirm','/api/v1/admin/auth/password-recovery/request','/api/v1/admin/auth/password-recovery/confirm','/api/v1/account-recovery/request','/api/v1/account-recovery/confirm','/api/v1/admin/auth/login','/api/v1/billing/webhooks/mercadopago','/api/v1/public/professional-spaces/{slug}','/api/v1/public/professional-spaces/{slug}/logo']);
    await app.ready();
    const paths=app.swagger().paths!;
    let probe=0;// Limite global (100/min por IP): cada sondagem usa um IP de origem distinto para exercitar autenticação, não o rate limit.
    for(const [path,operations] of Object.entries(paths)) {
      if(publicPaths.has(path))continue;
      for(const method of Object.keys(operations!)) {
        if(!['get','post','put','patch','delete'].includes(method))continue;
        const response=await app.inject({method:method.toUpperCase() as HTTPMethods,url:path.replace(/\{[^}]+\}/g,v7()),remoteAddress:`10.${(++probe>>8)&255}.${probe&255}.1`});
        expect(response.statusCode,`${method} ${path}`).toBe(401);
      }
    }
  });

  it('does not accept identity headers or query parameters in place of the authenticated account',async()=>{
    const a=await user(),b=await user();const r=await record(a);
    const response=await app.inject({method:'GET',url:`/api/v1/emotional-records/${r.id}`,
      headers:{authorization:`Bearer ${b.accessToken}`,'x-user-id':a.id,'x-role':'PATIENT','x-psychologist-id':a.id}});
    expect(response.statusCode).toBe(404);
    expect((await request(b,'GET',`/api/v1/emotional-records?patientId=${a.id}`)).statusCode).toBe(400);
    expect((await app.inject({url:`/api/v1/emotional-records/${r.id}`,headers:{'x-user-id':a.id,'x-role':'PATIENT'}})).statusCode).toBe(401);
  });
  it('denies real clinical rows without context, with a forged role, or with a blocked actor',async()=>{
    const patient=await user();const r=await record(patient);
    const note=(await request(patient,'POST','/api/v1/session-items',{content:'not exposed'})).json();
    for(const table of ['emotional_records','session_items']) {
      expect((await db.runtime.query(`SELECT id FROM app.${table}`)).rowCount).toBe(0);
      for(const role of ['PSYCHOLOGIST','ADMIN'] as const) {
        await withIdentity(db.runtime,{userId:patient.id,role},async c=>{
          expect((await c.query(`SELECT id FROM app.${table}`)).rowCount).toBe(0);
          expect((await c.query(`UPDATE app.${table} SET updated_at=now()`)).rowCount).toBe(0);
        });
      }
    }
    await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[patient.id]);
    expect((await request(patient,'GET',`/api/v1/session-items/${note.id}`)).statusCode).toBe(401);
    await withIdentity(db.runtime,patient.identity,async c=>{
      expect((await c.query('SELECT id FROM app.sessions')).rowCount).toBe(0);
      expect((await c.query('SELECT id FROM app.emotional_records WHERE id=$1',[r.id])).rowCount).toBe(0);
      expect((await c.query('SELECT id FROM app.session_items WHERE id=$1',[note.id])).rowCount).toBe(0);
    });
  });
  it('denies clinical content to ADMIN policies and services independently of the login restriction',async()=>{
    const patient=await user(),admin=await user();const r=await record(patient);
    const note=(await request(patient,'POST','/api/v1/session-items',{content:'owner only'})).json();
    await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);
    const actor:Identity={userId:admin.id,role:'ADMIN'};
    for(const operation of [
      ()=>sessionItems.get(actor,note.id), ()=>sessionItems.list(actor,patient.id,30,0),
      ()=>sessionItems.text(actor,'denied'), ()=>sessionItems.update(actor,note.id,'denied'),
      ()=>sessionItems.remove(actor,note.id), ()=>care.records.get(actor,r.id),
      ()=>care.records.shared(actor,patient.id,{limit:30,offset:0}),
    ]) await expect(operation()).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
    await withIdentity(db.runtime,actor,async c=>{
      expect((await c.query('SELECT id FROM app.sessions')).rowCount).toBe(0);
      expect((await c.query('SELECT * FROM app.emotional_records WHERE id=$1',[r.id])).rowCount).toBe(0);
      expect((await c.query('SELECT * FROM app.session_items WHERE id=$1',[note.id])).rowCount).toBe(0);
    });
    // Even impersonating the former database role cannot restore access to its own clinical rows.
    await withIdentity(db.runtime,{userId:admin.id,role:'PATIENT'},async c=>{
      expect((await c.query('SELECT id FROM app.sessions')).rowCount).toBe(0);
      expect((await c.query('SELECT * FROM app.session_items')).rowCount).toBe(0);
    });
  });
  it('isolates pooled connections after SQL errors and concurrent alternating patients',async()=>{
    const a=await user(),b=await user();await record(a);await record(b);
    await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT 1/0'))).rejects.toMatchObject({code:'22012'});
    await Promise.all(Array.from({length:12},async(_,index)=>{
      const actor=index%2?a:b;
      await withIdentity(db.runtime,actor.identity,async c=>{
        const rows=(await c.query('SELECT patient_id FROM app.emotional_records')).rows;
        expect(rows).toHaveLength(1);expect(rows[0].patient_id).toBe(actor.id);
      });
    }));
    const clients=await Promise.all(Array.from({length:4},()=>db.runtime.connect()));
    try {for(const client of clients) {
      expect((await client.query('SELECT app.current_user_id() AS id,app.current_app_role() AS role')).rows[0]).toEqual({id:null,role:null});
      expect((await client.query('SELECT id FROM app.session_items')).rowCount).toBe(0);
    }} finally {clients.forEach(c=>c.release());}
  });
  it('hides invitations, relationships and consent history from unrelated accounts',async()=>{
    const psych=await user('PSYCHOLOGIST'),other=await user('PSYCHOLOGIST'),patient=await user(),outsider=await user();
    const invitation=await invite(psych,patient);
    expect((await request(other,'DELETE',`/api/v1/invitations/${invitation.id}`)).statusCode).toBe(404);
    const accepted=await request(patient,'POST','/api/v1/invitations/accept',{token:invitation.token});const rel=accepted.json().id as string;
    expect((await request(patient,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(200);
    for(const actor of [other,outsider]) {
      expect((await request(actor,'GET',`/api/v1/relationships/${rel}`)).statusCode).toBe(404);
      expect((await request(actor,'POST',`/api/v1/relationships/${rel}/end`)).statusCode).toBe(404);
      await withIdentity(db.runtime,actor.identity,async c=>{
        expect((await c.query('SELECT id FROM app.invitations WHERE id=$1',[invitation.id])).rowCount).toBe(0);
        expect((await c.query('SELECT id FROM app.consents WHERE relationship_id=$1',[rel])).rowCount).toBe(0);
        expect((await c.query('SELECT user_id FROM app.patient_profiles WHERE user_id=$1',[patient.id])).rowCount).toBe(0);
      });
    }
  });
  it('verifies email only for its owner, once, without returning tokens through the API',async()=>{
    const a=await user('PATIENT',false),b=await user('PATIENT',false);
    const sent=await request(a,'POST','/api/v1/auth/email-verification/request');expect(sent.statusCode).toBe(202);await care.mail.deliverOne();
    const token=mail.latest(a.email,'verify-email');expect(sent.body).not.toContain(token);
    expect((await request(b,'POST','/api/v1/auth/email-verification/confirm',{token})).statusCode).toBe(400);
    expect((await request(a,'POST','/api/v1/auth/email-verification/confirm',{token})).statusCode).toBe(204);
    expect((await request(a,'POST','/api/v1/auth/email-verification/confirm',{token})).statusCode).toBe(400);
    expect((await request(a,'GET','/api/v1/me')).json().emailVerified).toBe(true);
    const hashes=await db.admin.query('SELECT token_hash FROM auth_private.email_verification_tokens WHERE user_id=$1',[a.id]);expect(hashes.rows[0].token_hash).toBe(hashRefreshToken(token));
  });
  it('requires verified psychologist and patient email and explicit acceptance',async()=>{
    const psych=await user('PSYCHOLOGIST',false),patient=await user('PATIENT',false),other=await user();
    const patientsBeforeVerification=await request(psych,'GET','/api/v1/psychologist/patients');
    expect(patientsBeforeVerification.statusCode).toBe(403);
    expect(patientsBeforeVerification.json().code).toBe('EMAIL_NOT_VERIFIED');
    const denied=await request(psych,'POST','/api/v1/invitations',{email:patient.email});expect(denied.statusCode).toBe(403);expect(denied.json().code).toBe('EMAIL_NOT_VERIFIED');
    await care.verification.request(psych.identity);await care.mail.deliverOne();await care.verification.confirm(psych.identity,mail.latest(psych.email,'verify-email'));
    const patientsAfterVerification=await request(psych,'GET','/api/v1/psychologist/patients');
    expect(patientsAfterVerification.statusCode).toBe(200);
    expect(patientsAfterVerification.json()).toEqual([]);
    const invitation=await invite(psych,patient);
    expect((await shared(psych,patient)).statusCode).toBe(404);
    expect((await request(other,'POST','/api/v1/invitations/accept',{token:invitation.token})).statusCode).toBe(404);
    expect((await request(patient,'POST','/api/v1/invitations/accept',{token:invitation.token})).json().code).toBe('EMAIL_NOT_VERIFIED');
    await care.verification.request(patient.identity);await care.mail.deliverOne();await care.verification.confirm(patient.identity,mail.latest(patient.email,'verify-email'));
    const accepted=await request(patient,'POST','/api/v1/invitations/accept',{token:invitation.token});expect(accepted.statusCode).toBe(201);
    expect((await request(patient,'POST','/api/v1/invitations/accept',{token:invitation.token})).statusCode).toBe(404);
    const r=(await request(patient,'GET',`/api/v1/relationships/${accepted.json().id}`)).json();expect(r.historyAccessFrom).toBe(r.startedAt);
  });
  it('allows basic follow-up on every official plan with a verified active relationship',async()=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user();
    await link(psych,patient);const entry=await record(patient);
    for(const code of ['TRIAL','GUEST','ESSENTIAL','PROFESSIONAL','ADVANCED','BETA']) {
      const status=code==='TRIAL'?'TRIALING':code==='GUEST'?'GUEST':code==='BETA'?'BETA':'ACTIVE';
      await db.admin.query(`UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code=$2),status=$3,billing_cycle=CASE WHEN $3='ACTIVE' THEN 'MONTHLY' ELSE NULL END,amount=CASE WHEN $3='ACTIVE' THEN 4990 ELSE 0 END,current_period_start=CASE WHEN $3='ACTIVE' THEN now() ELSE NULL END,current_period_end=CASE WHEN $3='ACTIVE' THEN now()+interval '30 days' ELSE NULL END WHERE psychologist_id=$1`,[psych.id,code,status]);
      const patients=await request(psych,'GET','/api/v1/psychologist/patients');
      expect(patients.statusCode,code).toBe(200);
      expect(patients.json().map((p:{id:string})=>p.id),code).toContain(patient.id);
      expect((await shared(psych,patient,entry.id)).statusCode,code).toBe(200);
    }
  });
  it('isolates A/A1 from B/B1 and applies the same record boundaries through RLS',async()=>{
    const pa=await user('PSYCHOLOGIST'),pb=await user('PSYCHOLOGIST'),a=await user(),b=await user();
    await link(pa,a);await link(pb,b);const ar=await record(a),br=await record(b);
    expect((await request(a,'GET',`/api/v1/emotional-records/${ar.id}`)).statusCode).toBe(200);
    expect((await request(a,'GET',`/api/v1/emotional-records/${br.id}`)).statusCode).toBe(404);
    expect((await shared(pa,a,ar.id)).statusCode).toBe(200);
    expect((await shared(pa,b,br.id)).statusCode).toBe(404);expect((await shared(pb,a,ar.id)).statusCode).toBe(404);
    expect((await shared(pa,a,br.id)).statusCode).toBe(404);
    const list=(await request(pa,'GET','/api/v1/psychologist/patients')).json();expect(list.map((x:{id:string})=>x.id)).toEqual([a.id]);expect(JSON.stringify(list)).not.toContain(a.email);
    await withIdentity(db.runtime,pa.identity,async c=>{expect((await c.query('SELECT id FROM app.emotional_records WHERE id=$1',[ar.id])).rowCount).toBe(1);expect((await c.query('SELECT id FROM app.emotional_records WHERE id=$1',[br.id])).rowCount).toBe(0);});
  });
  it('shows only linked patient note metadata on the professional home',async()=>{
    const p1=await user('PSYCHOLOGIST'),p2=await user('PSYCHOLOGIST'),a=await user(),b=await user();
    const rel=await link(p1,a);await link(p2,b);
    const own=(await request(a,'POST','/api/v1/session-items',{content:'PRIVATE-NOTE-FOR-A'}));
    const foreign=(await request(b,'POST','/api/v1/session-items',{content:'PRIVATE-NOTE-FOR-B'}));
    expect(own.statusCode,own.body).toBe(201);expect(foreign.statusCode,foreign.body).toBe(201);
    const response=await request(p1,'GET','/api/v1/psychologist/dashboard');
    expect(response.statusCode,response.body).toBe(200);
    const body=response.json();
    expect(body.recentSharedNotes).toEqual(expect.arrayContaining([expect.objectContaining({
      id:own.json().id,patientId:a.id,patientName:'Pessoa',type:'TEXT',
    })]));
    expect(body.noteCount7Days).toBe(1);
    expect(body.recentSharedNotes.some((item:{id:string})=>item.id===foreign.json().id)).toBe(false);
    expect(response.body).not.toContain('PRIVATE-NOTE-FOR-A');
    expect(response.body).not.toContain('PRIVATE-NOTE-FOR-B');
    expect(response.headers['cache-control']).toContain('no-store');
    expect((await request(a,'POST',`/api/v1/relationships/${rel}/end`)).statusCode).toBe(204);
    const revoked=(await request(p1,'GET','/api/v1/psychologist/dashboard')).json();
    expect(revoked.recentSharedNotes).toEqual([]);
    expect(revoked.noteCount7Days).toBe(0);
  });
  it('grants historical access only by explicit revocable consent',async()=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user(),outsider=await user();const rel=await link(psych,patient);
    await db.admin.query("UPDATE app.psychologist_patient_relationships SET started_at='2026-01-01 UTC',history_access_from='2026-01-01 UTC' WHERE id=$1",[rel]);
    const old=await record(patient,'2025-12-01T00:00:00Z');expect((await shared(psych,patient,old.id)).statusCode).toBe(404);
    expect((await request(psych,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(403);
    expect((await request(outsider,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(404);
    const grant=await request(patient,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'LAST_30_DAYS'});expect(grant.statusCode,grant.body).toBe(200);expect((await shared(psych,patient,old.id)).statusCode).toBe(404);
    expect((await request(patient,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'LAST_90_DAYS'})).statusCode).toBe(200);expect((await shared(psych,patient,old.id)).statusCode).toBe(200);
    expect((await request(patient,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(200);
    expect((await request(patient,'DELETE',`/api/v1/relationships/${rel}/history-consent`)).statusCode).toBe(200);expect((await shared(psych,patient,old.id)).statusCode).toBe(404);
    const history=(await request(patient,'GET','/api/v1/consents')).json();expect(history).toHaveLength(4);expect(history.filter((c:{revokedAt:string|null})=>c.revokedAt===null)).toHaveLength(1);
    await expect(withIdentity(db.runtime,psych.identity,c=>c.query("UPDATE app.psychologist_patient_relationships SET history_access_from='0001-01-01 UTC' WHERE id=$1",[rel]))).rejects.toMatchObject({code:'42501'});
  });
  it.each(['psychologist','patient'] as const)('revokes access when the %s ends the relationship and preserves journaling',async actor=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user();const rel=await link(psych,patient);const r=await record(patient);
    expect((await request(actor==='patient'?patient:psych,'POST',`/api/v1/relationships/${rel}/end`)).statusCode).toBe(204);
    expect((await shared(psych,patient,r.id)).statusCode).toBe(404);expect((await request(patient,'GET',`/api/v1/emotional-records/${r.id}`)).statusCode).toBe(200);
    await record(patient);expect((await request(patient,'GET','/api/v1/emotional-records')).json()).toHaveLength(2);
    expect((await request(patient,'GET',`/api/v1/relationships/${rel}`)).json().status).toBe(actor==='patient'?'REVOKED':'ENDED');
    await withIdentity(db.runtime,psych.identity,async c=>{expect((await c.query('SELECT id FROM app.emotional_records WHERE id=$1',[r.id])).rowCount).toBe(0);});
  });
  it('keeps next-session text exclusive to the patient and denies professionals and administrators',async()=>{
    const psych=await user('PSYCHOLOGIST'),otherPsych=await user('PSYCHOLOGIST'),a=await user(),b=await user(),admin=await user();const rel=await link(psych,a);
    expect((await request(a,'PUT',`/api/v1/relationships/${rel}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(200);
    await db.admin.query("UPDATE app.users SET role='ADMIN' WHERE id=$1",[admin.id]);admin.identity={userId:admin.id,role:'ADMIN'};admin.accessToken=await new TokenService(authConfig).issue(admin.identity,v7());
    const created=await request(a,'POST','/api/v1/session-items',{content:'SESSION-TEXT-CONTENT'});expect(created.statusCode,created.body).toBe(201);const id=created.json().id;
    expect((await request(a,'GET',`/api/v1/session-items/${id}`)).json().content).toBe('SESSION-TEXT-CONTENT');
    expect((await request(psych,'GET',`/api/v1/session-items/${id}`)).statusCode).toBe(403);
    for(const denied of [b,otherPsych,admin]) {
      for(const method of ['GET','PATCH','DELETE'] as const) {
        const response=await request(denied,method,`/api/v1/session-items/${id}`,method==='PATCH'?{content:'forged'}:undefined);
        expect([401,403,404]).toContain(response.statusCode);expect(response.body).not.toContain('SESSION-TEXT-CONTENT');
      }
      await withIdentity(db.runtime,denied.identity,async c=>{
        expect((await c.query('SELECT id FROM app.session_items WHERE id=$1',[id])).rowCount).toBe(0);
        expect((await c.query('UPDATE app.session_items SET updated_at=now() WHERE id=$1',[id])).rowCount).toBe(0);
      });
    }
    await record(a);expect((await shared(psych,a)).body).not.toContain('SESSION-TEXT-CONTENT');
    const persisted=(await db.admin.query('SELECT text_content_encrypted FROM app.session_items WHERE id=$1',[id])).rows[0];expect(JSON.stringify(persisted)).not.toContain('SESSION-TEXT-CONTENT');
    const audit=(await db.admin.query('SELECT * FROM app.audit_logs WHERE actor_user_id=$1',[a.id])).rows;expect(JSON.stringify(audit)).not.toMatch(/PRIVATE-NOTE|PRIVATE-CONTEXT/);
  });
  it('rejects IDOR and mass assignment across record/note writes and enforces database INSERT/UPDATE rules',async()=>{
    const a=await user(),b=await user(),psych=await user('PSYCHOLOGIST');const r=await record(a);
    for(const who of [b,psych])for(const method of ['PATCH','DELETE'] as const)expect([403,404]).toContain((await request(who,method,`/api/v1/emotional-records/${r.id}`,method==='PATCH'?{intensity:2}:undefined)).statusCode);
    expect((await request(a,'PATCH',`/api/v1/emotional-records/${r.id}`,{occurredAt:new Date().toISOString()})).statusCode).toBe(400);
    expect((await request(a,'POST','/api/v1/session-items',{content:'text',patientId:b.id})).statusCode).toBe(400);
    expect((await request(a,'POST','/api/v1/emotional-records',{emotionId,intensity:2,occurredAt:new Date().toISOString(),patientId:b.id})).statusCode).toBe(400);
    await expect(withIdentity(db.runtime,a.identity,c=>c.query("INSERT INTO app.session_items(id,patient_id,type,text_content_encrypted) VALUES($1,$2,'TEXT',$3)",[v7(),b.id,{}]))).rejects.toMatchObject({code:'42501'});
    await expect(withIdentity(db.runtime,a.identity,c=>c.query("INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at,context_tags,context_analysis_allowed) VALUES($1,$2,$3,2,now(),ARRAY['OTHER'],true)",[v7(),b.id,emotionId]))).rejects.toMatchObject({code:'42501'});
    await expect(withIdentity(db.runtime,a.identity,c=>c.query('UPDATE app.emotional_records SET patient_id=$1 WHERE id=$2',[b.id,r.id]))).rejects.toMatchObject({code:'42501'});
    expect((await request(a,'PATCH',`/api/v1/emotional-records/${r.id}`,{intensity:5,context:null,expectedVersion:1})).json().context).toBeNull();
  });
  it('soft-deletes content while retaining the patient account and encrypted stored data',async()=>{
    const a=await user();const r=await record(a);const note=(await request(a,'POST','/api/v1/session-items',{content:'retained private content'})).json();
    expect((await request(a,'PATCH',`/api/v1/session-items/${note.id}`,{content:'corrected private content',expectedVersion:1})).json().content).toBe('corrected private content');
    expect((await request(a,'DELETE',`/api/v1/session-items/${note.id}?expectedVersion=2`)).statusCode).toBe(204);expect((await request(a,'GET',`/api/v1/session-items/${note.id}`)).statusCode).toBe(404);
    expect((await request(a,'DELETE',`/api/v1/emotional-records/${r.id}?expectedVersion=1`)).statusCode).toBe(204);expect((await request(a,'GET',`/api/v1/emotional-records/${r.id}`)).statusCode).toBe(404);
    expect((await db.admin.query('SELECT deleted_at,context_encrypted FROM app.emotional_records WHERE id=$1',[r.id])).rows[0].deleted_at).toBeInstanceOf(Date);
    expect((await request(a,'GET','/api/v1/me')).statusCode).toBe(200);
  });
  it('enforces patient capacity under concurrent acceptance and allows no client override',async()=>{
    const psych=await user('PSYCHOLOGIST'),a=await user(),b=await user();
    await db.admin.query('UPDATE app.psychologist_profiles SET patient_limit=1 WHERE user_id=$1',[psych.id]);
    const ia=await invite(psych,a),ib=await invite(psych,b);
    const results=await Promise.all([request(a,'POST','/api/v1/invitations/accept',{token:ia.token}),request(b,'POST','/api/v1/invitations/accept',{token:ib.token})]);
    expect(results.map(r=>r.statusCode).sort()).toEqual([201,403]);expect(results.find(r=>r.statusCode===403)!.json().code).toBe('PATIENT_LIMIT_REACHED');
    expect((await db.admin.query("SELECT id FROM app.psychologist_patient_relationships WHERE psychologist_id=$1 AND status='ACTIVE'",[psych.id])).rowCount).toBe(1);
    expect((await request(psych,'POST','/api/v1/invitations',{email:a.email,patientLimit:99})).statusCode).toBe(400);
  });
  it('blocks expired trials without deleting records or disabling patient-owned notes',async()=>{
    const psych=await user('PSYCHOLOGIST'),a=await user();await link(psych,a);const r=await record(a);
    await db.admin.query("UPDATE app.subscriptions SET trial_started_at=now()-interval '31 days',trial_ends_at=now()-interval '1 day' WHERE psychologist_id=$1",[psych.id]);
    expect((await shared(psych,a,r.id)).json().code).toBe('SUBSCRIPTION_INACTIVE');
    expect((await request(psych,'POST','/api/v1/invitations',{email:a.email})).statusCode).toBe(403);
    await withIdentity(db.runtime,psych.identity,async c=>{expect((await c.query('SELECT id FROM app.emotional_records WHERE id=$1',[r.id])).rowCount).toBe(0);});
    expect((await request(a,'POST','/api/v1/session-items',{content:'still mine'})).statusCode).toBe(201);await record(a);
  });
  it('retries undelivered invitations and rejects expired/canceled tokens without creating a relationship',async()=>{
    const psych=await user('PSYCHOLOGIST'),a=await user();mail.fail=true;
    const failed=await request(psych,'POST','/api/v1/invitations',{email:a.email});expect(failed.statusCode).toBe(201);expect(await care.mail.deliverOne()).toBe('RETRY');expect(failed.body).not.toContain('smtp internal');
    expect((await db.admin.query('SELECT status FROM app.invitations WHERE psychologist_id=$1',[psych.id])).rows[0].status).toBe('PENDING');mail.fail=false;
    expect((await request(psych,'POST','/api/v1/invitations',{email:a.email})).statusCode).toBe(409);
    await db.admin.query("UPDATE care_private.mail_outbox SET available_at=now()-interval '1 second' WHERE status='PENDING'");
    expect(await care.mail.deliverOne()).toBe('DELIVERED');
    const expired={id:failed.json().id as string,token:mail.latest(a.email,'invitation')};await db.admin.query("UPDATE app.invitations SET created_at=now()-interval '8 days',expires_at=now()-interval '1 day' WHERE id=$1",[expired.id]);
    expect((await request(a,'POST','/api/v1/invitations/accept',{token:expired.token})).statusCode).toBe(404);
    expect((await db.admin.query('SELECT status FROM app.invitations WHERE id=$1',[expired.id])).rows[0].status).toBe('EXPIRED');
    const canceled=await invite(psych,a);expect((await request(psych,'DELETE',`/api/v1/invitations/${canceled.id}`)).statusCode).toBe(204);expect((await request(a,'POST','/api/v1/invitations/accept',{token:canceled.token})).statusCode).toBe(404);
    expect((await request(psych,'GET','/api/v1/relationships')).json()).toEqual([]);
  });
  it('validates intensity, occurrence date and catalog entries with a neutral emotion catalog',async()=>{
    const a=await user();const emotions=(await request(a,'GET','/api/v1/emotions')).json();expect(emotions).toHaveLength(12);expect(JSON.stringify(emotions)).not.toMatch(/cansaço|cansaco/);
    for(const data of [{intensity:0},{intensity:6},{emotionId:v7()},{occurredAt:'2100-01-01T00:00:00Z'}]) {
      expect((await request(a,'POST','/api/v1/emotional-records',{emotionId,intensity:3,occurredAt:new Date().toISOString(),...data})).statusCode).toBe(400);
    }
    expect((await request(a,'GET','/api/v1/session-items?limit=1000')).statusCode).toBe(400);
  });
  it('keeps consent specific to each relationship and does not inherit it on a new link',async()=>{
    const a=await user('PSYCHOLOGIST'),b=await user('PSYCHOLOGIST'),patient=await user();
    const old=await record(patient,'2025-12-01T00:00:00Z');const first=await link(a,patient);await link(b,patient);
    expect((await request(patient,'PUT',`/api/v1/relationships/${first}/history-consent`,{scope:'ALL_HISTORY'})).statusCode).toBe(200);
    expect((await shared(a,patient,old.id)).statusCode).toBe(200);expect((await shared(b,patient,old.id)).statusCode).toBe(404);
    expect((await request(patient,'POST',`/api/v1/relationships/${first}/end`)).statusCode).toBe(204);
    const second=await link(a,patient);expect(second).not.toBe(first);expect((await shared(a,patient,old.id)).statusCode).toBe(404);
    const fresh=await record(patient);expect((await shared(b,patient,fresh.id)).statusCode).toBe(200);
  });
  it('rejects incomplete trial grants and ended relationships without a termination date',async()=>{
    const psych=await user('PSYCHOLOGIST'),patient=await user();const rel=await link(psych,patient);
    await expect(db.admin.query('UPDATE app.psychologist_profiles SET patient_limit=NULL WHERE user_id=$1',[psych.id])).rejects.toMatchObject({code:'23514'});
    await expect(db.admin.query("UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=NULL WHERE id=$1",[rel])).rejects.toMatchObject({code:'23514'});
  });

 const queued=async(userId:string)=>(await db.admin.query('SELECT * FROM care_private.mail_outbox WHERE user_id=$1 ORDER BY created_at DESC,id DESC',[userId])).rows[0];
 it('queues verification without SMTP, encrypts the payload and clears it on successful delivery',async()=>{
  const a=await user('PATIENT',false);mail.messages=[];expect((await request(a,'POST','/api/v1/auth/email-verification/request')).statusCode).toBe(202);expect(mail.messages).toHaveLength(0);
  const j=await queued(a.id);expect(j.status).toBe('PENDING');await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT care_api.issue_verification($1)',[j.token_hash]))).rejects.toMatchObject({code:'42501'});expect(JSON.stringify(j)).not.toContain(a.email);expect(await care.mail.deliverOne()).toBe('DELIVERED');expect((await queued(a.id)).payload_encrypted).toBeNull();
  expect(hashRefreshToken(mail.latest(a.email,'verify-email'))).toBe(j.token_hash);await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT * FROM care_private.mail_outbox'))).rejects.toMatchObject({code:'42501'});
 });
 it('retries the same verification after SMTP failure without issuing a new token',async()=>{
  const a=await user('PATIENT',false);await care.verification.request(a.identity);const original=await queued(a.id);mail.fail=true;expect(await care.mail.deliverOne()).toBe('RETRY');expect((await queued(a.id)).attempts).toBe(1);mail.fail=false;
  await db.admin.query("UPDATE care_private.mail_outbox SET available_at=now()-interval '1 second' WHERE id=$1",[original.id]);expect(await care.mail.deliverOne()).toBe('DELIVERED');expect(hashRefreshToken(mail.latest(a.email,'verify-email'))).toBe(original.token_hash);
 });
 it('invalidates queued verification when a newer request replaces it',async()=>{
  const a=await user('PATIENT',false);await care.verification.request(a.identity);const old=await queued(a.id);await care.verification.request(a.identity);expect((await db.admin.query('SELECT status,payload_encrypted FROM care_private.mail_outbox WHERE id=$1',[old.id])).rows[0]).toEqual({status:'CANCELED',payload_encrypted:null});
  expect(await care.mail.deliverOne()).toBe('DELIVERED');expect(await care.mail.deliverOne()).toBe('EMPTY');expect(mail.messages.filter(m=>m.to===a.email)).toHaveLength(1);
 });
 it('does not send canceled invitations or mail for blocked accounts',async()=>{
  const psych=await user('PSYCHOLOGIST'),patient=await user('PATIENT',false);mail.messages=[];const invite=await care.invitations.create(psych.identity,patient.email);await care.invitations.cancel(psych.identity,invite.id);await care.verification.request(patient.identity);await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1",[patient.id]);
  expect(await care.mail.deliverOne()).toBe('EMPTY');expect(mail.messages).toHaveLength(0);expect((await queued(psych.id)).payload_encrypted).toBeNull();expect((await queued(patient.id)).payload_encrypted).toBeNull();
 });
 it('rechecks recipient after an email change and never delivers to the former address',async()=>{
  const a=await user('PATIENT',false);await care.verification.request(a.identity);await db.admin.query('UPDATE app.users SET email=$1 WHERE id=$2',[v7()+'@example.com',a.id]);expect(await care.mail.deliverOne()).toBe('SKIPPED');expect(mail.messages).toHaveLength(0);expect((await queued(a.id)).payload_encrypted).toBeNull();
 });
 it('claims exclusively and rejects acknowledgement by an expired or absent claim',async()=>{
  const a=await user('PATIENT',false);await care.verification.request(a.identity);const old=v7(),j=await queued(a.id);await db.runtime.query('SELECT * FROM care_api.claim_mail($1)',[old]);expect(await care.mail.deliverOne()).toBe('EMPTY');
  expect((await db.runtime.query('SELECT care_api.finish_mail($1,NULL,true) AS result',[j.id])).rows[0].result).toBe('SKIPPED');await db.admin.query("UPDATE care_private.mail_outbox SET lease_until=now()-interval '1 second' WHERE id=$1",[j.id]);
  expect((await db.runtime.query('SELECT care_api.finish_mail($1,$2,true) AS result',[j.id,old])).rows[0].result).toBe('SKIPPED');expect((await Promise.all([care.mail.deliverOne(),care.mail.deliverOne()])).sort()).toEqual(['DELIVERED','EMPTY']);expect(mail.messages).toHaveLength(1);
 });
 it('caps retries and clears ciphertext after terminal failure',async()=>{
  const psych=await user('PSYCHOLOGIST');mail.fail=true;const inv=await care.invitations.create(psych.identity,v7()+'@example.com');
  for(let i=1;i<=5;i++){await db.admin.query("UPDATE care_private.mail_outbox SET available_at=now()-interval '1 second' WHERE invitation_id=$1",[inv.id]);expect(await care.mail.deliverOne()).toBe(i===5?'FAILED':'RETRY');}
  const j=await queued(psych.id);expect(j.attempts).toBe(5);expect(j.payload_encrypted).toBeNull();expect(await care.mail.deliverOne()).toBe('EMPTY');
 });
 it('expires queued mail and rejects ciphertext moved between jobs',async()=>{
  const a=await user('PATIENT',false),b=await user('PATIENT',false);await care.verification.request(a.identity);await care.verification.request(b.identity);const ja=await queued(a.id),jb=await queued(b.id);
  await db.admin.query("UPDATE care_private.mail_outbox SET expires_at=now()-interval '1 second' WHERE id=$1",[ja.id]);await db.admin.query('UPDATE care_private.mail_outbox SET payload_encrypted=$1 WHERE id=$2',[ja.payload_encrypted,jb.id]);expect(await care.mail.deliverOne()).toBe('RETRY');expect(mail.messages).toHaveLength(0);expect((await queued(a.id)).status).toBe('EXPIRED');
 });
 it('rolls back token invalidation if the outbox insert fails',async()=>{
  const a=await user('PATIENT',false);await care.verification.request(a.identity);const previous=await queued(a.id);
  await expect(withIdentity(db.runtime,a.identity,c=>c.query('SELECT care_api.issue_verification_mail($1,$2,NULL,$3)',[hashRefreshToken('replacement'),v7(),a.email]))).rejects.toMatchObject({code:'23514'});
  expect((await queued(a.id)).id).toBe(previous.id);expect((await queued(a.id)).status).toBe('PENDING');expect(await care.mail.deliverOne()).toBe('DELIVERED');await care.verification.confirm(a.identity,mail.latest(a.email,'verify-email'));
 });
});


