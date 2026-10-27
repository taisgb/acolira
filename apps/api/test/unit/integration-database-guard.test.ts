import {afterEach,expect,it,vi} from 'vitest';
import {isolatedTestUrl} from '../integration/helpers/database.js';
afterEach(()=>vi.unstubAllEnvs());
it.each(['postgresql://postgres@localhost:5432/acolira_test','postgresql://postgres@127.0.0.1:55973/acolira_test_push'])('accepts dedicated local test databases independently of port: %s',value=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',value);expect(isolatedTestUrl().toString()).toBe(value);
});
it.each(['postgresql://postgres@localhost:5432/acolira','postgresql://postgres@remote.example/acolira_test','postgresql://postgres@localhost/acolira_restore_verified',''])('rejects production, remote and restore targets: %s',value=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',value);expect(()=>isolatedTestUrl()).toThrow();
});
