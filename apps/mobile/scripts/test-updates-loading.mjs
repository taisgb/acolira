import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(api) {
  class ApiError extends Error { constructor(status) { super('test'); this.status = status; } }
  const code = ts.transpileModule(readFileSync(new URL('../src/features/professional/notifications/model/unread.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, require: () => ({ api, ApiError }) };
  vm.runInNewContext(code, context);
  return { ...context.exports, ApiError };
}
test('missing session endpoint does not discard available updates', async () => {
  const model = load(async () => { throw new Error('unavailable'); });
  const [feed, sessions] = await Promise.all([Promise.resolve(['emotion', 'note', 'audio']), model.fetchSessionUpdates()]);
  assert.equal(feed.length, 3);
  assert.equal(sessions, null);
  assert.equal(model.unreadBadgeText({ count: 1, complete: false }), '1+');
});
test('successful empty session list is not an unavailable service', async () => {
  const page = { items: [], next: null };
  const model = load(async () => page);
  assert.equal(await model.fetchSessionUpdates(), page);
});
for (const status of [401, 403]) test(`authorization failure ${status} remains fatal`, async () => {
  const model = load(async () => { throw new model.ApiError(status); });
  await assert.rejects(model.fetchSessionUpdates(), { status });
});
