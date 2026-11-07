import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file, modules = {}) {
  const context = { exports: {}, require: key => { assert.ok(key in modules, key); return modules[key]; } };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText, context);
  return context.exports;
}
const shared = load('../../../packages/design-tokens/space-palette.ts');
const { colors } = load('../src/theme/tokens.ts');
const { paletteForTheme } = load('../src/features/professional-space/model/professional-space.ts', {
  '../../../../../../packages/design-tokens/space-palette': shared, '@/theme/tokens': { colors },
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
