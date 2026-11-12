import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/lib/time-zone.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const context = { exports: {}, Intl, Set, Map };
vm.runInNewContext(code, context);
const tz = context.exports;
const recordAttempt = (() => {
  const source = readFileSync(new URL('../src/features/patient/emotional-records/model/record-attempt.ts', import.meta.url), 'utf8');
  const out = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, out);
  return out.exports;
})();

test('shouldSyncDeviceTimeZone: ajuste manual nunca é sobreposto', () => {
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: 'America/Sao_Paulo', timeZoneSource: 'MANUAL' }, 'America/Manaus', null), false);
});
test('shouldSyncDeviceTimeZone: DEVICE divergente ou perfil nunca definido sincroniza', () => {
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: 'America/Sao_Paulo', timeZoneSource: 'DEVICE' }, 'America/Manaus', null), true);
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: null, timeZoneSource: null }, 'America/Manaus', null), true);
  assert.equal(tz.shouldSyncDeviceTimeZone(null, 'Europe/Lisbon', null), true);
});
test('shouldSyncDeviceTimeZone: igual ao perfil, ao último enviado ou inválido não sincroniza', () => {
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: 'America/Manaus', timeZoneSource: 'DEVICE' }, 'America/Manaus', null), false);
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: 'America/Sao_Paulo', timeZoneSource: 'DEVICE' }, 'America/Manaus', 'America/Manaus'), false);
  for (const bad of ['GMT', 'BRT', '+03:00', 'Etc/GMT+3', 'Nao/Existe', '', null, undefined, 'a'.repeat(80)]) {
    assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: null }, bad, null), false, String(bad));
  }
  assert.equal(tz.shouldSyncDeviceTimeZone({ timeZone: 'America/Sao_Paulo', timeZoneSource: 'DEVICE' }, 'UTC', null), true);
});
test('sincronizador: uma chamada por mudança, sem repetir e sem sobrepor manual', async () => {
  const calls = [];
  let device = 'America/Manaus';
  const sync = tz.createDeviceTimeZoneSync({ device: () => device, put: async value => { calls.push(value); return { timeZone: value, source: 'DEVICE' }; } });
  const stale = { timeZone: 'America/Sao_Paulo', timeZoneSource: 'DEVICE' };
  assert.deepEqual({ ...await sync.run('u1', stale) }, { timeZone: 'America/Manaus', source: 'DEVICE' });
  assert.equal(await sync.run('u1', stale), null); // perfil ainda desatualizado, mas já enviado
  device = 'Europe/Lisbon';
  assert.notEqual(await sync.run('u1', stale), null);
  assert.deepEqual(calls, ['America/Manaus', 'Europe/Lisbon']);
  assert.equal(await sync.run('u1', { timeZone: 'America/Recife', timeZoneSource: 'MANUAL' }), null);
  assert.equal(calls.length, 2);
  sync.reset();
  assert.notEqual(await sync.run('u1', stale), null); // nova sessão envia de novo
});
test('sincronizador: falha de rede permite nova tentativa; recusa 4xx não repete; erros não vazam', async () => {
  let fail = { status: 0 }, calls = 0;
  const sync = tz.createDeviceTimeZoneSync({ device: () => 'America/Manaus', put: async () => { calls++; if (fail) throw fail; return { timeZone: 'America/Manaus', source: 'DEVICE' }; } });
  assert.equal(await sync.run('u1', {}), null);
  assert.equal(await sync.run('u1', {}), null);
  assert.equal(calls, 2); // rede: tenta novamente na próxima ocasião
  fail = { status: 400 };
  assert.equal(await sync.run('u1', {}), null);
  assert.equal(await sync.run('u1', {}), null);
  assert.equal(calls, 3); // 4xx: não repete o mesmo valor
  assert.equal(await sync.run('u2', {}), null); // outra conta tem memória própria
  assert.equal(calls, 4);
});
test('sincronizador: chamadas simultâneas geram um único envio', async () => {
  let calls = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  const sync = tz.createDeviceTimeZoneSync({ device: () => 'America/Manaus', put: async () => { calls++; await gate; return { timeZone: 'America/Manaus', source: 'DEVICE' }; } });
  const first = sync.run('u1', {});
  assert.equal(await sync.run('u1', {}), null);
  release();
  await first;
  assert.equal(calls, 1);
});
test('lista de fusos: fallback com Brasil e UTC; Brasil em português primeiro', () => {
  const fallback = tz.buildTimeZoneOptions(null);
  const ids = fallback.map(option => option.id);
  assert.ok(ids.includes('UTC') && ids.includes('America/Sao_Paulo') && ids.includes('America/Noronha'));
  assert.equal(fallback.length, tz.BRAZIL_TIME_ZONES.length + 1);
  assert.equal(fallback[0].label, 'Brasília (America/Sao_Paulo)');
  assert.ok(fallback.some(option => option.label === 'Manaus (America/Manaus)'));
  assert.ok(fallback.some(option => option.label === 'Fernando de Noronha (America/Noronha)'));
  assert.ok(fallback.some(option => option.label === 'Rio Branco (America/Rio_Branco)'));
  const rich = tz.buildTimeZoneOptions(['Europe/Lisbon', 'America/Sao_Paulo', 'America/New_York', 'Etc/GMT+3', 'Invalido']);
  assert.deepEqual([...rich.filter(option => !option.brazil).map(option => option.id)], ['UTC', 'America/New_York', 'Europe/Lisbon']);
  assert.equal(rich.filter(option => option.id === 'America/Sao_Paulo').length, 1);
});
test('busca de fusos ignora acento e caixa', () => {
  const options = tz.buildTimeZoneOptions(['Europe/Lisbon']);
  assert.deepEqual([...tz.filterTimeZones(options, 'belem').map(o => o.id)], ['America/Belem']);
  assert.deepEqual([...tz.filterTimeZones(options, 'CUIABÁ').map(o => o.id)], ['America/Cuiaba']);
  assert.deepEqual([...tz.filterTimeZones(options, 'lisbon').map(o => o.id)], ['Europe/Lisbon']);
  assert.equal(tz.filterTimeZones(options, '').length, options.length);
  assert.equal(tz.filterTimeZones(options, 'zzzz').length, 0);
});
test('descrição da origem e mensagens de erro', () => {
  assert.deepEqual({ ...tz.describeTimeZone({ timeZone: 'America/Manaus', timeZoneSource: 'MANUAL' }, 'Europe/Lisbon') }, { zone: 'Manaus (America/Manaus)', origin: 'Definido manualmente' });
  assert.equal(tz.describeTimeZone({ timeZone: null }, 'Europe/Lisbon').origin, 'Automático (do aparelho)');
  assert.equal(tz.describeTimeZone(null, null).zone, null);
  assert.match(tz.timeZoneErrorMessage(400), /não é válido/);
  assert.match(tz.timeZoneErrorMessage(403), /não pode/);
  assert.match(tz.timeZoneErrorMessage(429), /Muitas/);
  assert.match(tz.timeZoneErrorMessage(0), /conexão/);
});
test('autoria: o fuso é capturado uma vez e o reenvio idempotente usa o mesmo valor', () => {
  let zone = 'America/Manaus', ids = 0, clock = new Date('2026-11-12T01:00:00Z');
  const deps = { newId: () => `id-${++ids}`, now: () => clock, deviceTimeZone: () => zone };
  const base = { emotionId: 'e1', intensity: 3 };
  const first = recordAttempt.resolveRecordAttempt(null, 'fp', deps);
  zone = 'Europe/Lisbon'; clock = new Date('2026-11-12T05:00:00Z'); // o aparelho mudou antes do reenvio
  const retry = recordAttempt.resolveRecordAttempt(first, 'fp', deps);
  assert.equal(retry, first);
  assert.deepEqual({ ...recordAttempt.recordRequestBody(retry, base) }, { ...recordAttempt.recordRequestBody(first, base) });
  assert.equal(recordAttempt.recordRequestBody(retry, base).timeZone, 'America/Manaus');
  assert.equal(ids, 2);
  const edited = recordAttempt.resolveRecordAttempt(first, 'outro', deps); // conteúdo mudou: nova autoria
  assert.equal(edited.timeZone, 'Europe/Lisbon');
});
test('autoria: sem fuso confiável o campo é omitido', () => {
  const attempt = recordAttempt.resolveRecordAttempt(null, 'fp', { newId: () => 'x', now: () => new Date(0), deviceTimeZone: () => null });
  assert.equal('timeZone' in recordAttempt.recordRequestBody(attempt, {}), false);
});
