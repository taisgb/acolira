import {createHash,randomBytes} from 'node:crypto';
import {v7} from 'uuid';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect} from 'vitest';
import {createTestDatabase} from './helpers/database.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import {loadAuthConfig} from '../../src/modules/auth/config.js';
import {AuthService} from '../../src/modules/auth/service.js';
import {CryptoService} from '../../src/infrastructure/crypto/service.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {PushDeviceService} from '../../src/modules/push-devices/service.js';

const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),authConfig=loadAuthConfig({JWT_SECRET_BASE64:randomBytes(32).toString('base64')});
const crypto=new CryptoService(new LocalKeyProvider(new Map([['test',randomBytes(32)]]),'test'));
let db:Awaited<ReturnType<typeof createTestDatabase>>,auth:AuthService,devices:PushDeviceService,app:Awaited<ReturnType<typeof buildApp>>;
async function user(){const email=v7()+'@example.com',password=randomBytes(24).toString('hex');await auth.register({email,password,role:'PATIENT',displayName:'Push test'});const pair=await auth.login(email,password),verified=await auth.authenticate('Bearer '+pair.accessToken);return {token:pair.accessToken,id:verified.identity.userId,sessionId:verified.sessionId};}
const token='ExpoPushToken['+'A'.repeat(44)+']';
const register=(u:Awaited<ReturnType<typeof user>>,installation=v7(),value=token)=>app.inject({method:'PUT',url:'/api/v1/me/push-device',headers:{authorization:'Bearer '+u.token},payload:{installationId:installation,platform:'ANDROID',provider:'EXPO',token:value,appVersion:'0.28.0'}});

describe.sequential('push device registry',()=>{
  beforeAll(async()=>{db=await createTestDatabase();auth=await AuthService.create(db.runtime,authConfig);devices=new PushDeviceService(db.runtime,crypto);});
  beforeEach(async()=>{app=await buildApp(config,{auth,pushDevices:devices,checkDatabase:async()=>{}});});
  afterEach(async()=>{await app.close();});afterAll(async()=>{await db.close();});
  it('stores only encrypted provider tokens and never returns them',async()=>{
    const u=await user(),installation=v7(),r=await register(u,installation);expect(r.statusCode,r.body).toBe(200);expect(r.body).not.toContain(token);
    const row=(await db.admin.query('SELECT user_id,session_id,installation_id,token_hash,token_encrypted,revoked_at FROM auth_private.push_devices WHERE installation_id=$1',[installation])).rows[0];
    expect(row).toMatchObject({user_id:u.id,session_id:u.sessionId,installation_id:installation,token_hash:createHash('sha256').update(token).digest('hex'),revoked_at:null});
    expect(JSON.stringify(row.token_encrypted)).not.toContain(token);
  });
  it('rebinds an installation to the current authenticated account and denies the former owner',async()=>{
    const first=await user(),second=await user(),installation=v7();expect((await register(first,installation)).statusCode).toBe(200);expect((await register(second,installation,'ExpoPushToken['+'B'.repeat(44)+']')).statusCode).toBe(200);
    const denied=await app.inject({method:'DELETE',url:'/api/v1/me/push-device',headers:{authorization:'Bearer '+first.token},payload:{installationId:installation}});expect(denied.statusCode).toBe(404);
    const row=(await db.admin.query('SELECT user_id,revoked_at FROM auth_private.push_devices WHERE installation_id=$1',[installation])).rows[0];expect(row.user_id).toBe(second.id);expect(row.revoked_at).toBeNull();
  });
  it('automatically revokes the device when its login session is revoked',async()=>{
    const u=await user(),installation=v7();expect((await register(u,installation)).statusCode).toBe(200);
    const out=await app.inject({method:'POST',url:'/api/v1/auth/logout',headers:{authorization:'Bearer '+u.token}});expect(out.statusCode).toBe(204);
    const row=(await db.admin.query('SELECT revoked_at FROM auth_private.push_devices WHERE installation_id=$1',[installation])).rows[0];expect(row.revoked_at).toBeInstanceOf(Date);
  });
  it('rejects malformed tokens and mass-assignment fields before persistence',async()=>{
    const u=await user(),installation=v7();const r=await app.inject({method:'PUT',url:'/api/v1/me/push-device',headers:{authorization:'Bearer '+u.token},payload:{installationId:installation,platform:'ANDROID',provider:'EXPO',token:'not-a-token',appVersion:'0.28.0',userId:u.id}});expect(r.statusCode).toBe(400);expect((await db.admin.query('SELECT id FROM auth_private.push_devices WHERE installation_id=$1',[installation])).rowCount).toBe(0);
  });
});
