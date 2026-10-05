import {it,expect,vi,afterEach} from 'vitest';
import Fastify from 'fastify';
import {cycleOutcome,registerMonitoredWorkers} from '../../src/infrastructure/jobs/heartbeat.js';
const monitor=()=>({register:vi.fn(async()=>{}),pulse:vi.fn(async()=>{}),start:vi.fn(async()=>{}),finish:vi.fn(async()=>{}),stop:vi.fn(async()=>{})});
afterEach(()=>vi.useRealTimers());
it('normalizes outcomes without storing arbitrary provider messages',()=>{
 for(const [raw,expected] of [['EMPTY','IDLE'],['DONE','OK'],['DELIVERED','OK'],['DELETED','OK'],['RETRY','RETRY'],['PENDING','RETRY'],['FAILED','REVIEW'],['REVIEW','REVIEW'],['secret provider error','ERROR']])expect(cycleOutcome(raw!)).toBe(expected);
});
it('registers before listening, pulses independently and never executes disabled workers',async()=>{
 const app=Fastify({logger:false}),m=monitor(),run=vi.fn(async()=> 'IDLE' as const),disabled=vi.fn(async()=> 'OK' as const);
 registerMonitoredWorkers(app,m,[{name:'CARE_MAIL',enabled:true,pollMs:5000,run},{name:'STORAGE_CLEANUP',enabled:false,pollMs:5000,run:disabled}]);
 try{await app.ready();expect(m.register).toHaveBeenCalledTimes(1);expect(run).not.toHaveBeenCalled();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});await app.listen({host:'127.0.0.1',port:0});
 await vi.advanceTimersByTimeAsync(15000);expect(m.pulse).toHaveBeenCalledTimes(1);expect(run).toHaveBeenCalledTimes(3);
 }finally{await app.close();vi.useRealTimers();}
 expect(disabled).not.toHaveBeenCalled();expect(m.stop).toHaveBeenCalledTimes(1);
});
it('keeps processing during telemetry failure, sanitizes errors and drains before marking stopped',async()=>{
 const app=Fastify({logger:false}),m=monitor(),warn=vi.spyOn(app.log,'warn');let entered!:()=>void,release!:()=>void;
 const seen=new Promise<void>(r=>{entered=r;}),pending=new Promise<void>(r=>{release=r;});
 m.start.mockRejectedValue(new Error('SECRET telemetry'));const run=vi.fn(async()=>{entered();await pending;throw Error('SECRET provider');});
 registerMonitoredWorkers(app,m,[{name:'CARE_MAIL',enabled:true,pollMs:5,run}]);
 try{await app.listen({host:'127.0.0.1',port:0});await seen;const closing=app.close();await new Promise(r=>setTimeout(r,10));expect(m.stop).not.toHaveBeenCalled();release();await closing;
 expect(m.finish).toHaveBeenCalledWith('CARE_MAIL',expect.any(String),'ERROR');expect(m.stop).toHaveBeenCalledTimes(1);expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET');
 }finally{release();await app.close();}
});
it('refuses to start if persistent registration fails',async()=>{
 const app=Fastify({logger:false}),m=monitor(),run=vi.fn(async()=> 'OK' as const);m.register.mockRejectedValue(new Error('registration unavailable'));
 registerMonitoredWorkers(app,m,[{name:'CARE_MAIL',enabled:true,pollMs:5000,run}]);try{await expect(app.ready()).rejects.toThrow('registration unavailable');expect(run).not.toHaveBeenCalled();}finally{await app.close();}
});

