import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
// Carrega TS-fonte via CommonJS; imports relativos são resolvidos recursivamente.
function load(file, modules = {}) {
  const path = fileURLToPath(new URL(file, import.meta.url));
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
const INSTITUTIONAL = { strong: '#124D3C', soft: '#E5F0E8' };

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
test('institutional derived tones come from paletteForHex of the institutional green', () => {
  const t = resolveTheme('a', space({ active: false }));
  const d = shared.paletteForHex('#124D3C');
  assert.equal(d.strong, '#124D3C'); // sem escurecimento: strong institucional intacto
  assert.deepEqual([t.pressed, t.faint, t.border], [d.pressed, d.faint, d.border]);
});
