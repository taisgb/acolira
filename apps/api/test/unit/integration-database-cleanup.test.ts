import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ pools: [] as { query: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }[], failMigration: false, foreignDatabase: false }));
vi.mock('pg', () => ({ default: { Pool: vi.fn(function () {
  const pool = { query: vi.fn(async (sql: string) => {
    if (sql.startsWith('SHOW')) return { rows: [{ server_version_num: '170000' }] };
    if (sql.includes('pg_database')) return { rows: [{ datname: state.foreignDatabase ? 'shared_database' : 'acolira_test' }] };
    return { rows: [] };
  }), end: vi.fn(async () => {}) };
  state.pools.push(pool);
  return pool;
}) } }));
vi.mock('../../../../tools/disposable-postgres.mjs', () => ({ assertDisposableContainer: vi.fn(async () => {}) }));
vi.mock('../../src/infrastructure/database/migrate.js', () => ({ migrate: vi.fn(async () => { if (state.failMigration) throw new Error('synthetic migration failure'); }) }));
import { createTestDatabase } from '../integration/helpers/database.js';
afterEach(() => { vi.unstubAllEnvs(); state.pools.length = 0; state.failMigration = false; state.foreignDatabase = false; });
function configure() {
  vi.stubEnv('TEST_DATABASE_ADMIN_URL', 'postgresql://postgres@127.0.0.1:5432/acolira_test');
  vi.stubEnv('ACOLIRA_DISPOSABLE_POSTGRES', '1');
}
it('closes the admin pool after isolation refusal without issuing writes', async () => {
  configure(); state.foreignDatabase = true;
  await expect(createTestDatabase()).rejects.toThrow(/not exclusive/);
  expect(state.pools).toHaveLength(1);
  expect(state.pools[0]!.end).toHaveBeenCalledOnce();
  expect(state.pools[0]!.query.mock.calls.every(([sql]) => /^(SHOW|SELECT)/.test(String(sql)))).toBe(true);
});
it('closes every established pool after a migration failure and preserves the original error', async () => {
  configure(); state.failMigration = true;
  await expect(createTestDatabase()).rejects.toThrow('synthetic migration failure');
  expect(state.pools).toHaveLength(3);
  for (const pool of state.pools) expect(pool.end).toHaveBeenCalledOnce();
});
