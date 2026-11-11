import { afterEach, expect, it, vi } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { AppError } from '../../src/shared/errors.js';
import type { AuthService } from '../../src/modules/auth/service.js';
import type { ProfessionalNotificationService } from '../../src/modules/notifications/service.js';

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map(app => app.close())); });

async function fixture() {
  const unreadCount = vi.fn(async () => ({ count: 1 }));
  const emotionList = vi.fn(async () => ({items:[],next:null}));
  const emotionRead = vi.fn(async () => undefined);
  const emotionRecordRead = vi.fn(async () => undefined);
  const sessionList = vi.fn(async () => ({items:[],next:null}));
  const sessionRead = vi.fn(async () => undefined);
  const notifications = {unreadCount,emotionList,emotionRead,emotionRecordRead,sessionList,sessionRead} as unknown as ProfessionalNotificationService;
  const auth = {
    authenticate: async (header?:string) => {
      if (!header) throw new AppError('AUTHENTICATION_REQUIRED',401);
      return { identity:{userId:v7(),role:header==='Bearer professional'?'PSYCHOLOGIST':header==='Bearer admin'?'ADMIN':'PATIENT'},sessionId:v7()};
    },
  } as unknown as AuthService;
  const app = await buildApp(loadConfig({NODE_ENV:'test',LOG_LEVEL:'silent',DATABASE_URL:'postgresql://localhost/acolira_test'}),
    {checkDatabase:async()=>{},auth,notifications});
  apps.push(app);
  return {app,unreadCount,emotionList,emotionRead,emotionRecordRead,sessionList,sessionRead};
}

it.each(['/api/v1/me/updates/unread-count','/api/v1/me/emotional-updates'])(
  'requires authenticated professional at %s', async url => {
    const {app,unreadCount,emotionList} = await fixture();
    expect((await app.inject({url})).statusCode).toBe(401);
    expect((await app.inject({url,headers:{authorization:'Bearer patient'}})).statusCode).toBe(403);
    expect(unreadCount).not.toHaveBeenCalled();expect(emotionList).not.toHaveBeenCalled();
  });
it.each(['/api/v1/me/updates/unread-count','/api/v1/me/emotional-updates','/api/v1/me/session-updates'])(
  'denies ADMIN at %s without reaching the service', async url => {
    const {app,unreadCount,emotionList,sessionList} = await fixture();
    expect((await app.inject({url,headers:{authorization:'Bearer admin'}})).statusCode).toBe(403);
    expect(unreadCount).not.toHaveBeenCalled();expect(emotionList).not.toHaveBeenCalled();expect(sessionList).not.toHaveBeenCalled();
  });
it('validates pagination and returns a private no-store unread count', async () => {
  const {app,unreadCount,emotionList} = await fixture();
  const headers={authorization:'Bearer professional'};
  expect((await app.inject({url:'/api/v1/me/emotional-updates?beforeId='+v7(),headers})).statusCode).toBe(400);
  expect(emotionList).not.toHaveBeenCalled();
  const result=await app.inject({url:'/api/v1/me/updates/unread-count',headers});
  expect(result.statusCode).toBe(200);expect(result.headers['cache-control']).toContain('no-store');
  expect(result.json()).toEqual({count:1});expect(unreadCount).toHaveBeenCalledOnce();
});
it('denies forged body attributes and only accepts UUIDs on scoped reads',async()=>{
  const {app,emotionRead,emotionRecordRead}=await fixture();
  const headers={authorization:'Bearer professional'};
  const id=v7();
  for(const path of ['/api/v1/me/emotional-updates/'+id+'/read','/api/v1/me/emotional-records/'+id+'/read']) {
    expect((await app.inject({method:'PATCH',url:path,headers,payload:{psychologistId:v7()}})).statusCode).toBe(400);
    expect((await app.inject({method:'PATCH',url:path,headers:{authorization:'Bearer patient'}})).statusCode).toBe(403);
    expect((await app.inject({method:'PATCH',url:path.replace(id,'invalid-id'),headers})).statusCode).toBe(400);
    expect((await app.inject({method:'PATCH',url:path,headers})).statusCode).toBe(204);
  }
  expect(emotionRead).toHaveBeenCalledOnce();expect(emotionRecordRead).toHaveBeenCalledOnce();
});

it('returns three updates without collapsing their count to one',async()=>{
 const {app,unreadCount}=await fixture();unreadCount.mockResolvedValue({count:3});
 const response=await app.inject({url:'/api/v1/me/updates/unread-count',headers:{authorization:'Bearer professional'}});
 expect(response.statusCode).toBe(200);expect(response.json()).toEqual({count:3});
});
it('restricts session update listing and read receipts to authenticated professionals',async()=>{
 const {app,sessionList,sessionRead}=await fixture();
 expect((await app.inject({url:'/api/v1/me/session-updates'})).statusCode).toBe(401);
 expect((await app.inject({url:'/api/v1/me/session-updates',headers:{authorization:'Bearer patient'}})).statusCode).toBe(403);
 expect(sessionList).not.toHaveBeenCalled();
 const headers={authorization:'Bearer professional'};
 expect((await app.inject({url:'/api/v1/me/session-updates',headers})).statusCode).toBe(200);
 expect((await app.inject({method:'PATCH',url:`/api/v1/me/session-updates/${v7()}/read`,headers})).statusCode).toBe(204);
 expect(sessionRead).toHaveBeenCalledTimes(1);
});
