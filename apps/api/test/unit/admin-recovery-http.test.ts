import {expect,it,vi} from 'vitest';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import type {PasswordRecoveryService} from '../../src/modules/password-recovery/service.js';
const config=loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'});
it('routes administrative recovery through its fixed scope and rate limits anonymous requests',async()=>{
 const recovery={request:vi.fn(),confirm:vi.fn()} as unknown as PasswordRecoveryService;
 const app=await buildApp(config,{recovery,checkDatabase:async()=>{}});
 try{
  for(let i=0;i<10;i++)expect((await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/request',payload:{email:'missing@example.com'}})).statusCode).toBe(202);
  expect(recovery.request).toHaveBeenCalledWith({email:'missing@example.com'},true);
  expect((await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/request',payload:{email:'missing@example.com'}})).statusCode).toBe(429);
  expect((await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/confirm',payload:{token:'A'.repeat(43),newPassword:'a-long-new-password'}})).statusCode).toBe(204);
  expect(recovery.confirm).toHaveBeenCalledWith({token:'A'.repeat(43),newPassword:'a-long-new-password'},true);
  expect((await app.inject({method:'POST',url:'/api/v1/admin/auth/password-recovery/request',payload:{email:'x@example.com',role:'PATIENT'}})).statusCode).toBe(429);
 }finally{await app.close();}
});
