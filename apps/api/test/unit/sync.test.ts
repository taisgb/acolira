import {describe,it,expect} from 'vitest';
import {canonical,checkVersion,clientId} from '../../src/shared/sync.js';
describe('sync conflict contracts',()=>{
 it('canonicalizes key ordering and omitted undefined without dropping falsy values',()=>{expect(canonical({b:undefined,a:0,c:false,d:null})).toBe(canonical({d:null,c:false,a:0}));expect(canonical({a:0})).not.toBe(canonical({}));});
 it('requires expectedVersion for resources created by the mobile queue',()=>{expect(()=>checkVersion({version:1,client_generated_id:'client',deleted_at:null},{})).toThrow('EXPECTED_VERSION_REQUIRED');});
 it('rejects stale updates and accepts retries of the same deletion version',()=>{expect(()=>checkVersion({version:2,client_generated_id:'client',deleted_at:null},{expectedVersion:1})).toThrow('VERSION_CONFLICT');expect(()=>checkVersion({version:2,client_generated_id:'client',deleted_at:new Date()},{expectedVersion:1},true)).not.toThrow();});
 it('requires UUID v7 identifiers without accepting arbitrary idempotency strings',()=>{expect(clientId.safeParse('00000000-0000-4000-8000-000000000000').success).toBe(false);expect(clientId.safeParse('01996C00-0000-7000-8000-000000000001').data).toBe('01996c00-0000-7000-8000-000000000001');});
});
