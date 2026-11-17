import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertDisposableContainer } from './disposable-postgres.mjs';
const id = 'a'.repeat(64);
const env = { ACOLIRA_POSTGRES_CONTAINER: id, TEST_DATABASE_ADMIN_URL: 'postgresql://postgres@127.0.0.1:5432/acolira_test' };
function fixture(change = () => {}, connected = '12345', dataDirectory = '/var/lib/postgresql/data') {
  const container = { Id: id, State: { Running: true }, Config: { Image: 'postgres:17', Labels: { 'acolira.disposable': 'true' } }, Mounts: [{ Type: 'tmpfs', Destination: '/var/lib/postgresql/data' }], NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5432' }] } } };
  change(container);
  const queries = [];
  const admin = { async query(sql) { queries.push(sql); return { rows: [{ system_identifier: connected, data_directory: dataDirectory }] }; } };
  const run = (_, args) => args[0] === 'inspect' ? JSON.stringify([container]) : '12345\n';
  return { admin, run, queries };
}
test('accepts only the same cluster in a labelled running container with tmpfs storage', async () => {
  const f = fixture();
  await assertDisposableContainer(f.admin, env, f.run);
  assert.equal(f.queries.length, 1);
});
test('accepts Docker --tmpfs metadata without persistent mounts', async () => {
  const f = fixture(c => { c.Mounts = []; c.HostConfig = { Tmpfs: { '/var/lib/postgresql/data': '' } }; });
  await assertDisposableContainer(f.admin, env, f.run);
  assert.equal(f.queries.length, 1);
});
for (const [name, change] of [
  ['persistent volume', c => c.Mounts[0].Type = 'volume'],
  ['host bind', c => c.Mounts.push({ Type: 'bind', Destination: '/other' })],
  ['missing mount', c => c.Mounts = []],
  ['unlabelled container', c => c.Config.Labels = {}],
  ['stopped container', c => c.State.Running = false],
  ['different container', c => c.Id = 'b'.repeat(64)],
  ['different image', c => c.Config.Image = 'postgres:16'],
  ['different port', c => c.NetworkSettings.Ports['5432/tcp'][0].HostPort = '5433'],
  ['public port', c => c.NetworkSettings.Ports['5432/tcp'][0].HostIp = '0.0.0.0'],
  ['additional public port', c => c.NetworkSettings.Ports['5432/tcp'].push({ HostIp: '0.0.0.0', HostPort: '5433' })],
]) test(`refuses ${name} without querying PostgreSQL`, async () => {
  const f = fixture(change);
  await assert.rejects(assertDisposableContainer(f.admin, env, f.run), /Cannot verify/);
  assert.deepEqual(f.queries, []);
});
test('refuses a connection to a different cluster with identical test database names', async () => {
  const f = fixture(() => {}, '99999');
  await assert.rejects(assertDisposableContainer(f.admin, env, f.run), /does not belong/);
  assert.ok(f.queries.every(sql => sql.startsWith('SELECT ')));
});
for (const [name, overrides] of [
  ['missing container', { ACOLIRA_POSTGRES_CONTAINER: '' }],
  ['remote host', { TEST_DATABASE_ADMIN_URL: 'postgresql://postgres@remote/acolira_test' }],
  ['connection options', { TEST_DATABASE_ADMIN_URL: env.TEST_DATABASE_ADMIN_URL + '?host=remote' }],
]) test(`refuses ${name} before Docker or SQL`, async () => {
  await assert.rejects(assertDisposableContainer({ query() { assert.fail('SQL'); } }, { ...env, ...overrides }, () => assert.fail('Docker')));
});
test('fails closed when Docker is unavailable', async () => {
  const f = fixture();
  await assert.rejects(assertDisposableContainer(f.admin, env, () => { throw Error('unavailable'); }), /Cannot verify/);
  assert.deepEqual(f.queries, []);
});
test('refuses a cluster configured outside the tmpfs data directory', async () => {
  const f = fixture(() => {}, '12345', '/var/lib/postgresql/data-persistent');
  await assert.rejects(assertDisposableContainer(f.admin, env, f.run), /outside disposable tmpfs/);
});
