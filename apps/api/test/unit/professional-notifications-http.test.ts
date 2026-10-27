import {afterEach,it,expect,vi} from 'vitest';
import {v7} from 'uuid';
import {AppError} from '../../src/shared/errors.js';
import {buildApp} from '../../src/app.js';
import {loadConfig} from '../../src/config/env.js';
import type {AuthService} from '../../src/modules/auth/service.js';
import type {ProfessionalNotificationService} from '../../src/modules/notifications/service.js';
const apps:Awaited<ReturnType<typeof buildApp>>[]=[];
afterEach(async()=>{await Promise.all(apps.splice(0).map(a=>a.close()));});
async function fixture(){
 const preferences=vi.fn(async()=>({available:true,preferences:[{kind:'GOAL_CHECKIN',enabled:false}]}));
 const update=vi.fn(async()=>undefined),list=vi.fn(async()=>({items:[],next:null})),read=vi.fn(async()=>undefined);
 const notifications={preferences,update,list,read} as unknown as ProfessionalNotificationService;
 const auth={authenticate:async(header?:string)=>{if(!header)throw new AppError('AUTHENTICATION_REQUIRED',401);return {identity:{userId:v7(),role:header==='Bearer professional'?'PSYCHOLOGIST':'PATIENT'},sessionId:v7()};}} as unknown as AuthService;
 const app=await buildApp(loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),{checkDatabase:async()=>{},auth,notifications});
 apps.push(app);return {app,preferences,update,list,read};
}
it.each(['/api/v1/me/notification-preferences','/api/v1/me/notifications'])('denies anonymous and patient access to %s',async url=>{
 const {app}=await fixture();
 expect((await app.inject({url})).statusCode).toBe(401);
 expect((await app.inject({url,headers:{authorization:'Bearer patient'}})).statusCode).toBe(403);
});
it('returns private preferences and rejects forged owners and unsupported categories',async()=>{
 const {app,update}=await fixture();const headers={authorization:'Bearer professional'};
 const response=await app.inject({url:'/api/v1/me/notification-preferences',headers});
 expect(response.statusCode).toBe(200);expect(response.headers['cache-control']).toContain('no-store');
 for(const payload of [{kind:'GOAL_CHECKIN',enabled:true,userId:v7()},{kind:'PATIENT_RECORD',enabled:true}]){
  expect((await app.inject({method:'PUT',url:'/api/v1/me/notification-preferences',headers,payload})).statusCode).toBe(400);
 }
 expect(update).not.toHaveBeenCalled();
 expect((await app.inject({method:'PUT',url:'/api/v1/me/notification-preferences',headers,payload:{kind:'GOAL_CHECKIN',enabled:true}})).statusCode).toBe(204);
 expect(update).toHaveBeenCalledOnce();
});
it('validates pagination and read actions within the authenticated route',async()=>{
 const {app,list,read}=await fixture();const headers={authorization:'Bearer professional'};
 expect((await app.inject({url:'/api/v1/me/notifications?beforeId='+v7(),headers})).statusCode).toBe(400);
 expect(list).not.toHaveBeenCalled();
 expect((await app.inject({url:'/api/v1/me/notifications',headers})).json()).toEqual({items:[],next:null});
 const id=v7();expect((await app.inject({method:'PATCH',url:'/api/v1/me/notifications/'+id+'/read',headers})).statusCode).toBe(204);
 expect(read).toHaveBeenCalledOnce();
});
