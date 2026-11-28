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
const { colors } = load('../src/theme/tokens.ts', { '@acolira/design-tokens': shared });
const { paletteForTheme } = load('../src/features/professional-space/model/professional-space.ts', {
  '@acolira/design-tokens': shared, '@/theme/tokens': { colors },
});
test('mobile uses the shared contrast-safe palette for authorized HEX', () => {
  assert.deepEqual(paletteForTheme('PLUM', '#FFFF00'), shared.paletteForHex('#FFFF00'));
});
test('absent or invalid HEX preserves the existing theme and default', () => {
  assert.equal(paletteForTheme('PLUM').strong, '#70566D');
  assert.equal(paletteForTheme('PLUM', null).strong, '#70566D');
  assert.equal(paletteForTheme('PLUM', 'red').strong, '#70566D');
  assert.equal(paletteForTheme().strong, colors.primary);
});
