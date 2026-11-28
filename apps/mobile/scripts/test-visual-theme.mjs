import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
// Carrega TS-fonte via CommonJS; imports relativos são resolvidos recursivamente.
function load(file, modules = {}) {
  // O require recursivo passa caminho absoluto (no Windows, 'D:\\...' seria lido como esquema de URL).
  const path = isAbsolute(file) ? file : fileURLToPath(new URL(file, import.meta.url));
  const context = { exports: {}, require: key => {
    if (key in modules) return modules[key];
    assert.ok(key.startsWith('.'), key);
    return load(resolve(dirname(path), key + '.ts'), modules);
  } };
  vm.runInNewContext(ts.transpileModule(readFileSync(path, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText, context);
  return context.exports;
}
const shared = load('../../../packages/design-tokens/src/index.ts');
const { paletteForTheme } = load('../src/features/professional-space/model/professional-space.ts', {
  '@acolira/design-tokens': shared, '@/theme/tokens': { colors: shared.nativeColors },
});
const { resolveTheme } = load('../src/features/professional-space/model/use-professional-visual-theme.ts', {
  react: {}, 'expo-router': {}, '@acolira/design-tokens': shared,
  '@/lib/api': { ApiError: class {}, api: () => {} },
  '@/features/professional-space/model/professional-space': { paletteForTheme },
  '@/providers/auth-provider': { useAuth: () => ({}) },
});
const HEX = /^#[0-9A-F]{6}$/;
const TONES = ['strong', 'pressed', 'soft', 'faint', 'border'];
const space = (o = {}) => ({ enabled: true, active: true, accentTheme: 'PLUM', accentHex: null, customColorEnabled: false, ...o });
const check = t => { for (const k of TONES) assert.match(t[k], HEX, k); };
// Decisão de 11/11/2026: institucional #365D4C = paleta SAGE do pacote.
const INSTITUTIONAL = { strong: '#365D4C', soft: '#DCE9E2' };

test('named theme keeps previous strong/soft and exposes 5 valid tones', () => {
  const t = resolveTheme('a1', space());
  check(t);
  assert.equal(t.strong, '#70566D');
  assert.equal(t.soft, '#EAE1E8');
  assert.deepEqual(TONES.map(k => t[k]), TONES.map(k => shared.ACCENT_PALETTES.PLUM[k]));
  assert.equal(t.accountId, 'a1');
  assert.equal(t.canPersonalize, true);
});
test('accentHex wins only when customColorEnabled is true', () => {
  const on = resolveTheme('a', space({ accentHex: '#FFFF00', customColorEnabled: true }));
  check(on);
  assert.deepEqual(TONES.map(k => on[k]), TONES.map(k => shared.paletteForHex('#FFFF00')[k]));
  const off = resolveTheme('a', space({ accentHex: '#FFFF00', customColorEnabled: false }));
  check(off);
  assert.equal(off.strong, '#70566D');
  assert.equal(off.soft, '#EAE1E8');
});
test('inactive or disabled space falls back to institutional', () => {
  for (const s of [space({ active: false }), space({ enabled: false })]) {
    const t = resolveTheme('a', s);
    check(t);
    assert.equal(t.strong, INSTITUTIONAL.strong);
    assert.equal(t.soft, INSTITUTIONAL.soft);
    assert.equal(t.canPersonalize, s.enabled === true);
  }
});
test('institutional tones are the full SAGE palette of the package (no derivation)', () => {
  const t = resolveTheme('a', space({ active: false }));
  assert.equal(shared.defaultAccentPalette, shared.ACCENT_PALETTES.SAGE);
  assert.deepEqual(TONES.map(k => t[k]), TONES.map(k => shared.ACCENT_PALETTES.SAGE[k]));
  assert.equal(t.strong, '#365D4C');
});
test('personalized flag: SAGE chosen by account is true, inactive/disabled fallback is false', () => {
  const sage = resolveTheme('a', space({ accentTheme: 'SAGE' }));
  assert.equal(sage.strong, INSTITUTIONAL.strong);
  assert.equal(sage.personalized, true);
  assert.equal(resolveTheme('a', space({ active: false })).personalized, false);
  assert.equal(resolveTheme('a', space({ enabled: false })).personalized, false);
  assert.equal(resolveTheme('a', space({ accentTheme: 'PLUM' })).personalized, true);
});
