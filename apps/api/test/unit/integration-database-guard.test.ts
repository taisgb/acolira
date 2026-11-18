import {afterEach,expect,it,vi} from 'vitest';
// Container identity is exercised independently by tools/disposable-postgres.test.mjs.
vi.mock('../../../../tools/disposable-postgres.mjs',()=>({assertDisposableContainer:vi.fn()}));
import {assertDisposableCluster,isolatedTestUrl,rollbackThroughMigration} from '../integration/helpers/database.js';
afterEach(()=>vi.unstubAllEnvs());
it.each(['postgresql://postgres@localhost:5432/acolira_test','postgresql://postgres@127.0.0.1:55973/acolira_test_push'])('accepts dedicated local test databases independently of port: %s',value=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',value);expect(isolatedTestUrl().toString()).toBe(value);
});
it.each(['postgresql://postgres@localhost:5432/acolira','postgresql://postgres@remote.example/acolira_test','postgresql://postgres@localhost/acolira_restore_verified',''])('rejects production, remote and restore targets: %s',value=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',value);expect(()=>isolatedTestUrl()).toThrow();
});
// OP-02 negative tests: a fake admin records SQL; nothing beyond catalog reads may run.
const local='postgresql://postgres@localhost:5432/acolira_test';
function fakeAdmin(databases:string[]=['acolira_test'],roles:string[]=[]){
 const queries:string[]=[];
 return {queries,query:async(sql:string)=>{queries.push(sql);if(sql.includes('pg_database'))return {rows:databases.map(datname=>({datname}))};if(sql.includes('pg_roles'))return {rows:roles.map(rolname=>({rolname}))};throw new Error('unexpected statement');}} as unknown as Parameters<typeof assertDisposableCluster>[0]&{queries:string[]};
}
it('accepts a declared disposable cluster that only holds Acolira test objects',async()=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',local);vi.stubEnv('ACOLIRA_DISPOSABLE_POSTGRES','1');
 const admin=fakeAdmin(['acolira_test','acolira_test_web_0123456789ab','acolira_restore_1731'],['acolira_migrator','acolira_app']);
 await expect(assertDisposableCluster(admin)).resolves.toBeUndefined();
 expect(admin.queries.every(sql=>/^SELECT (datname|rolname) FROM pg_/.test(sql))).toBe(true);
});
it.each([[['acolira_test','acolira'],[]],[['acolira_test','billing'],[]],[['acolira_test'],['acolira_app','billing_app']]])('refuses shared clusters before altering roles: %j %j',async(databases,roles)=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',local);vi.stubEnv('ACOLIRA_DISPOSABLE_POSTGRES','1');
 const admin=fakeAdmin(databases,roles);
 await expect(assertDisposableCluster(admin)).rejects.toThrow(/not exclusive/);
 expect(admin.queries.some(sql=>/ALTER|CREATE|DROP|TRUNCATE/.test(sql))).toBe(false);
});
it('refuses undeclared clusters without querying them',async()=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',local);vi.stubEnv('ACOLIRA_DISPOSABLE_POSTGRES','');
 const admin=fakeAdmin();
 await expect(assertDisposableCluster(admin)).rejects.toThrow(/ACOLIRA_DISPOSABLE_POSTGRES/);
 expect(admin.queries).toEqual([]);
});
it('refuses destructive rollback with a pool not created by the verified helper',async()=>{
 vi.stubEnv('TEST_DATABASE_ADMIN_URL',local);
 const admin=fakeAdmin();
 await expect(rollbackThroughMigration(admin as unknown as import('pg').Pool,'0075_admin_plan_grants.up.sql')).rejects.toThrow(/verified disposable test pool/);
 expect(admin.queries).toEqual([]);
});
