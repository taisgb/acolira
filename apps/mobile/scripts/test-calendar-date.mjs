import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, Intl, Date };
  vm.runInNewContext(code, context);
  return context.exports;
}
const cal = load('../src/lib/calendar-date.ts');
const period = (() => {
  // period.ts depende de @/lib/calendar-date e de psychologist.ts; injeta o módulo real.
  const code = ts.transpileModule(readFileSync(new URL('../src/features/professional/patients/model/period.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, require: (id) => id.endsWith('calendar-date') ? cal : { analyticsRange: (days) => cal.localDayRange(days) }, Date };
  vm.runInNewContext(code, context);
  return context.exports;
})();
const withZone = (zone, fn) => { const before = process.env.TZ; process.env.TZ = zone; try { fn(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; } };

test('addDays atravessa virada de mês, de ano e ano bissexto', () => {
  assert.equal(cal.addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(cal.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(cal.addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(cal.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(cal.addDays('2026-03-01', -1), '2026-02-28');
  assert.throws(() => cal.addDays('2026-02-30', 1));
});
test('horário de verão de outros países não altera a sequência de datas', () => {
  // Europa: 29/03/2026 (23h) e 25/10/2026 (25h); EUA: 08/03 e 01/11.
  assert.deepEqual([...cal.daysEndingAt('2026-03-30', 3)], ['2026-03-28', '2026-03-29', '2026-03-30']);
  assert.equal(cal.addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(cal.addDays('2026-11-01', 1), '2026-11-02');
  for (const zone of ['Europe/Lisbon', 'America/New_York', 'America/Manaus', 'UTC']) withZone(zone, () => assert.equal(cal.addDays('2026-03-28', 2), '2026-03-30'));
});
test('hoje local depende do fuso do aparelho: Manaus x Lisboa x UTC', () => {
  const instant = new Date('2026-11-12T02:30:00Z');
  withZone('America/Manaus', () => assert.equal(cal.todayLocal(instant), '2026-11-11'));
  withZone('Europe/Lisbon', () => assert.equal(cal.todayLocal(instant), '2026-11-12'));
  withZone('UTC', () => assert.equal(cal.todayLocal(instant), '2026-11-12'));
  const summer = new Date('2026-07-12T23:30:00Z'); // Lisboa em UTC+1
  withZone('Europe/Lisbon', () => assert.equal(cal.todayLocal(summer), '2026-07-13'));
  withZone('UTC', () => assert.equal(cal.todayLocal(summer), '2026-07-12'));
});
test('dateKeyInTimeZone usa o fuso informado e rejeita fuso inválido', () => {
  const instant = new Date('2026-11-12T02:30:00Z');
  assert.equal(cal.dateKeyInTimeZone(instant, 'America/Manaus'), '2026-11-11');
  assert.equal(cal.dateKeyInTimeZone(instant, 'Europe/Lisbon'), '2026-11-12');
  assert.equal(cal.dateKeyInTimeZone(instant, 'Nao/Existe'), null);
});
test('from/to locais: Manaus de madrugada UTC não avança o dia', () => {
  const instant = new Date('2026-01-01T01:00:00Z');
  withZone('America/Manaus', () => assert.deepEqual({ ...cal.localDayRange(7, instant) }, { from: '2025-12-25', to: '2026-01-01' }));
  withZone('UTC', () => assert.deepEqual({ ...cal.localDayRange(7, instant) }, { from: '2025-12-26', to: '2026-01-02' }));
  withZone('America/Manaus', () => assert.deepEqual({ ...period.periodRange('ALL') }.to, cal.addDays(cal.todayLocal(), 1)));
});
test('periodStart usa a meia-noite local, não 00:00Z', () => {
  withZone('America/Manaus', () => {
    const start = period.periodStart(7);
    assert.equal(new Date(start).getHours(), 0);
    assert.equal(cal.localDateKey(new Date(start)), cal.localDayRange(7).from);
  });
  assert.equal(period.periodStart('ALL'), null);
});
test('rótulos pt-BR a partir de YYYY-MM-DD não deslocam o dia em nenhum fuso', () => {
  for (const zone of ['America/Manaus', 'Pacific/Kiritimati', 'Europe/Lisbon', 'UTC']) withZone(zone, () => {
    assert.equal(cal.dayMonthLabel('2026-11-05'), '5 nov');
    assert.equal(cal.weekdayShortLabel('2026-11-05'), 'qui');
    assert.equal(cal.dateBRLabel('2026-11-05'), '05/11/2026');
    assert.equal(cal.dayMonthNumericLabel('2026-01-09'), '09/01');
  });
  assert.equal(cal.weekdayShortLabel('2026-11-08'), 'dom');
});
test('série de 30 dias: preenche ausentes sem UTC e respeita o servidor quando completa', () => {
  const empty = (date) => ({ date, recordCount: 0, meanIntensity: null });
  const partial = [{ date: '2026-11-10', recordCount: 2, meanIntensity: 3 }, { date: '2026-11-12', recordCount: 1, meanIntensity: 4 }];
  const filled = cal.fillDailySeries(partial, 30, '2026-11-12', empty);
  assert.equal(filled.length, 30);
  assert.equal(filled[0].date, '2026-10-14');
  assert.equal(filled[29].date, '2026-11-12');
  assert.equal(filled[28].recordCount, 0);
  assert.equal(filled[27].meanIntensity, 3);
  const full = cal.daysEndingAt('2026-11-11', 30).map(date => ({ date, recordCount: 1, meanIntensity: 2 }));
  const kept = cal.fillDailySeries(full, 30, '2026-11-12', empty);
  assert.equal(kept[29].date, '2026-11-11');
  assert.equal(kept.every(row => row.recordCount === 1), true);
  assert.equal(cal.fillDailySeries([], 30, '2026-03-01', empty)[0].date, '2026-01-31');
});

test('visões individuais enviam days (o servidor usa o calendário do paciente), não from/to do aparelho', () => {
  assert.deepEqual([7, 30, 90].map(days => period.periodDays(days)), [7, 30, 90]);
  assert.equal(period.periodDays('ALL'), 366);
});
