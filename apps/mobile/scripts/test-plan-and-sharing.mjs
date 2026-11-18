import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(rel) {
  const file = new URL(rel, import.meta.url);
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports });
  return exports;
}
const plan = load('../src/features/professional/model/plan-availability.ts');
const share = load('../src/features/patient/session-notes/model/sharing-notice.ts');
const freq = load('../src/features/goals/model/frequency-text.ts');

test('plano: erro de consulta nunca vira "fora do plano"', () => {
  assert.equal(plan.featureAccess(null, 'THERAPEUTIC_LIBRARY'), 'error');
  assert.equal(plan.featureAccess(undefined, 'THERAPEUTIC_LIBRARY'), 'error');
  assert.equal(plan.featureAccess({ THERAPEUTIC_LIBRARY: true }, 'THERAPEUTIC_LIBRARY'), 'available');
  assert.equal(plan.featureAccess({ THERAPEUTIC_LIBRARY: false }, 'THERAPEUTIC_LIBRARY'), 'not-included');
  assert.equal(plan.featureAccess({}, 'THERAPEUTIC_LIBRARY'), 'not-included');
  assert.equal(plan.featureAccess({ THERAPEUTIC_LIBRARY: 1 }, 'THERAPEUTIC_LIBRARY'), 'not-included');
});

test('plano: personalização e textos/rota', () => {
  assert.equal(plan.personalizationAccess(true), 'available');
  assert.equal(plan.personalizationAccess(false), 'not-included');
  assert.equal(plan.PLAN_NOTICES.assignActivity, 'A indicação de atividades faz parte de planos com Biblioteca Terapêutica.');
  assert.equal(plan.BILLING_ROUTE, '/(psychologist)/account/billing');
});

test('aviso de compartilhamento por situação de vínculo', () => {
  assert.equal(share.sharingNotice('active', ' Marina Alves '), 'O que você registrar aqui (texto e áudio) fica disponível para Marina Alves enquanto o vínculo estiver ativo e o histórico autorizado. Não são anotações privadas.');
  assert.match(share.sharingNotice('active', ''), /para quem acompanha você em terapia enquanto o vínculo estiver ativo e o histórico autorizado\. Não são anotações privadas\./);
  assert.match(share.sharingNotice('none', 'Marina'), /^Quando você tiver vínculo com uma psicóloga/);
  assert.match(share.sharingNotice('none'), /Não são anotações privadas\.$/);
  for (const s of ['error', 'loading']) {
    assert.equal(share.sharingNotice(s, 'Marina'), 'Estes registros são compartilhados com a psicóloga vinculada à sua conta.');
    assert.doesNotMatch(share.sharingNotice(s), /privad[ao]s? para você|permanecem disponíveis para você/);
  }
});

test('lembrete no composer: texto e áudio, sem afirmar privacidade', () => {
  assert.match(share.composerReminder('TEXT', 'active', 'Marina'), /^Este texto ficará disponível para Marina enquanto o vínculo estiver ativo e o histórico autorizado\./);
  assert.match(share.composerReminder('AUDIO', 'active', 'Marina'), /^Este áudio ficará disponível para Marina enquanto o vínculo estiver ativo e o histórico autorizado\./);
  for (const k of ['TEXT', 'AUDIO']) for (const s of ['active', 'none', 'error', 'loading']) {
    assert.match(share.composerReminder(k, s, 'Marina'), /Não é uma anotação privada\.$/);
    assert.doesNotMatch(share.composerReminder(k, s), /permissões da sua conta/);
  }
});

test('metas: frequência semanal "X vezes por semana" e "N de X nesta semana"', () => {
  assert.equal(freq.timesPerWeek(1), '1 vez por semana');
  assert.equal(freq.timesPerWeek(3), '3 vezes por semana');
  assert.equal(freq.weeklyProgress(2, 3), '2 de 3 nesta semana');
  assert.equal(freq.weeklyProgressSpoken(1, 1), '1 de 1 vez nesta semana');
  assert.equal(freq.weeklyProgressSpoken(2, 5), '2 de 5 vezes nesta semana');
});
