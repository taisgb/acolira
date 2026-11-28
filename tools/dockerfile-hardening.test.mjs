import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Verificacao estatica da imagem de release da API (nao exige Docker).
const text = readFileSync(new URL('../Dockerfile.api', import.meta.url), 'utf8');
const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
const stages = [];
for (const line of lines) {
  const from = /^FROM\s+\S+(?:\s+AS\s+(\w[\w-]*))?/i.exec(line);
  if (from) stages.push({ name: from[1] ?? `stage${stages.length}`, lines: [] });
  else stages.at(-1)?.lines.push(line);
}
const runtime = stages.at(-1);

test('API image is multi-stage and the final stage is unprivileged', () => {
  assert.ok(stages.length >= 3, 'build, prod-deps and runtime stages expected');
  assert.equal(runtime.name, 'runtime');
  const user = runtime.lines.filter(line => /^USER\s/.test(line));
  assert.deepEqual(user, ['USER node']);
  assert.ok(runtime.lines.findIndex(line => line === 'USER node') > runtime.lines.findIndex(line => /^COPY\s/.test(line)), 'USER node comes after COPY');
});

test('NODE_ENV is production in the runtime stage and never development anywhere', () => {
  assert.ok(runtime.lines.includes('ENV NODE_ENV=production'));
  assert.doesNotMatch(text, /NODE_ENV=development/);
  for (const stage of stages.slice(0, -1)) assert.ok(!stage.lines.some(line => /NODE_ENV/.test(line)), `${stage.name} must keep devDependencies available`);
});

test('runtime stage has no compilers, no source copy and no secrets', () => {
  const runtimeText = runtime.lines.join('\n');
  assert.doesNotMatch(runtimeText, /\b(make|g\+\+|python3)\b/);
  assert.doesNotMatch(runtimeText, /COPY\s+(--\S+\s+)*\.\s/);
  assert.doesNotMatch(runtimeText, /apps\/api\/(src|test)\b/);
  assert.doesNotMatch(lines.join('\n'), /(^|[\s/])\.env\b|PASSWORD|SECRET|TOKEN=/i);
  assert.match(runtimeText, /ffmpeg/);
});

test('runtime installs production dependencies only and exposes a liveness healthcheck', () => {
  const prod = stages.find(stage => stage.name === 'prod-deps');
  assert.ok(prod.lines.some(line => /pnpm install .*--prod .*--frozen-lockfile/.test(line) || /pnpm install .*--frozen-lockfile .*--prod/.test(line)));
  assert.ok(runtime.lines.some(line => line.startsWith('HEALTHCHECK') || /HEALTHCHECK/.test(line)));
  assert.match(text, /health\/live/);
  assert.doesNotMatch(text, /health\/ready/);
});
