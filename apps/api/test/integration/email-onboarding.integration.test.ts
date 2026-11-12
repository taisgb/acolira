import {randomBytes} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {v7} from 'uuid';
import {createTestDatabase} from './helpers/database.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {createCareServices} from '../../src/modules/care/services.js';
import type {EmailMessage} from '../../src/infrastructure/email/service.js';

const config=loadConfig({NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/acolira_test',LOG_LEVEL:'silent'});
const authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const messages:EmailMessage[]=[];
const crypto=new CryptoService(new LocalKeyProvider(new Map([['mail-onboarding-test',randomBytes(32)]]),'mail-onboarding-test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>;
let auth:AuthService;
let care:ReturnType<typeof createCareServices>;
const password='Synthetic-onboarding-password-2026';

beforeAll(async()=>{
  db=await createTestDatabase();
  auth=await AuthService.create(db.runtime,authConfig);
  care=createCareServices(db.runtime,config,crypto,{send:async message=>{messages.push(message);}});
  auth.useRegistrationMail(care.mail);
});
afterAll(async()=>{await db?.close();});

describe.sequential('automatic onboarding transactional emails',()=>{
  it.each(['PATIENT','PSYCHOLOGIST'] as const)('sends verify email and exactly one welcome for %s',async role=>{
    messages.length=0;
    const email=`${v7()}@example.test`;
    await auth.register({email,password,role,displayName:'Pessoa de teste'});
    expect(await care.mail.deliverOne()).toBe('DELIVERED');
    const verify=messages.find(m=>m.to===email&&m.kind==='verify-email');
    expect(verify?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const pair=await auth.login(email,password);
    const identity=(await auth.authenticate(`Bearer ${pair.accessToken}`)).identity;
    await care.verification.confirm(identity,verify!.token);
    expect(await care.mail.deliverOne()).toBe('DELIVERED');
    const welcome=messages.filter(m=>m.to===email&&m.kind==='welcome');
    expect(welcome).toHaveLength(1);
    expect(welcome[0]?.recipientRole).toBe(role);
    await expect(care.verification.confirm(identity,verify!.token)).rejects.toMatchObject({code:'INVALID_VERIFICATION_TOKEN'});
    await auth.register({email,password,role,displayName:'Repetida'});
    expect(await care.mail.deliverOne()).toBe('EMPTY');
    expect((await db.admin.query<{count:string}>(
      "SELECT count(*)::text AS count FROM care_private.mail_outbox WHERE user_id=$1 AND kind='welcome'",
      [identity.userId])).rows[0]?.count).toBe('1');
  });
});
