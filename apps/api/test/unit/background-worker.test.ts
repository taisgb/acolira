import { afterEach,describe,expect,it,vi } from 'vitest';
import Fastify from 'fastify';
import { startPollingWorker } from '../../src/infrastructure/jobs/loop.js';
import { registerBillingRecovery } from '../../src/modules/billing/worker.js';
import { loadBillingConfig } from '../../src/modules/billing/config.js';
afterEach(()=>vi.useRealTimers());
describe('background worker lifecycle',()=>{
 it('runs one task at a time and drains the active task on stop',async()=>{
  vi.useFakeTimers();let release!:()=>void;const run=vi.fn(()=>new Promise<void>(resolve=>{release=resolve;}));const failure=vi.fn();const stop=startPollingWorker(run,1000,failure);
  await vi.advanceTimersByTimeAsync(1000);expect(run).toHaveBeenCalledTimes(1);await vi.advanceTimersByTimeAsync(10000);expect(run).toHaveBeenCalledTimes(1);
  let drained=false;const closing=stop().then(()=>{drained=true;});await Promise.resolve();expect(drained).toBe(false);release();await closing;await vi.advanceTimersByTimeAsync(10000);expect(run).toHaveBeenCalledTimes(1);expect(failure).not.toHaveBeenCalled();
 });
 it('reports a failure safely and continues polling',async()=>{
  vi.useFakeTimers();const run=vi.fn<()=>Promise<void>>().mockRejectedValueOnce(new Error('secret')).mockResolvedValue();const failed=vi.fn();const stop=startPollingWorker(run,1000,failed);
  await vi.advanceTimersByTimeAsync(2000);expect(run).toHaveBeenCalledTimes(2);expect(failed).toHaveBeenCalledExactlyOnceWith();await stop();
 });
 it('does not start after being stopped before the first interval',async()=>{
  vi.useFakeTimers();const run=vi.fn(async()=>{});const stop=startPollingWorker(run,1000,()=>{});await stop();await vi.advanceTimersByTimeAsync(2000);expect(run).not.toHaveBeenCalled();
 });
 it('starts only after Fastify listens and stops during close',async()=>{
  const app=Fastify({logger:false});let started!:()=>void;const seen=new Promise<void>(resolve=>{started=resolve;});const runOne=vi.fn(async()=>{started();return 'EMPTY' as const;});registerBillingRecovery(app,{runOne},5);
  try{await app.ready();expect(runOne).not.toHaveBeenCalled();await app.listen({host:'127.0.0.1',port:0});await seen;}finally{await app.close();}
  const calls=runOne.mock.calls.length;await new Promise(resolve=>setTimeout(resolve,20));expect(runOne).toHaveBeenCalledTimes(calls);
 });
 it('validates the explicit opt-out and polling bounds',()=>{
  expect(loadBillingConfig().BILLING_RECOVERY_WORKER_ENABLED).toBe(true);expect(loadBillingConfig({BILLING_RECOVERY_WORKER_ENABLED:'false'}).BILLING_RECOVERY_WORKER_ENABLED).toBe(false);
  for(const env of [{BILLING_RECOVERY_WORKER_ENABLED:'yes'},{BILLING_RECOVERY_POLL_MS:'0'},{BILLING_RECOVERY_POLL_MS:'60001'}])expect(()=>loadBillingConfig(env)).toThrow('Invalid billing configuration');
 });
});
