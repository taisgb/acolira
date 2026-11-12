import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const options = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS };
function compile(file, modules, change = source => source) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(change(readFileSync(new URL(file, import.meta.url), 'utf8')), { compilerOptions: options }).outputText,
    { exports, require(name) { assert.ok(name in modules, name); return modules[name]; } });
  return exports;
}
const pushed = [];
function render(theme) {
  const jsx = (type, props) => typeof type === 'function' ? type(props) : ({ type, ...props });
  const module = compile('../src/features/professional/space/screens/ProfessionalPersonalizationScreen.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'expo-router': { useRouter: () => ({ push: route => pushed.push(route) }) },
    '@/features/professional/model/plan-availability': compile('../src/features/professional/model/plan-availability.ts', {}),
    '@/shared/ui': { Button: 'Button', Empty: 'Empty', Screen: 'Screen', Title: 'Title' },
    'react-native': { View: 'View' }, '@/providers/auth-provider': { useAuth: () => ({ user: { id: 'authenticated-owner' } }) },
    '@/features/professional-space/model/use-professional-visual-theme': { useProfessionalVisualTheme: () => theme },
    '@/theme/tokens': { colors: {} }, './ProfessionalAddressScreen': { __esModule: true, default: 'SpaceEditor' },
  });
  return module.default();
}
test('deep links cannot open the space editor without verified permission; the plan state is explained', () => {
  const result = render({ ready: true, canPersonalize: false, strong: '#365D4C' });
  assert.equal(result.type, 'Screen');
  const [title, empty, button] = result.children;
  assert.equal(title.children, 'Personalizar espaço');
  assert.equal(empty.type, 'Empty'); assert.match(empty.description, /faz parte de planos com Espaço Profissional/);
  assert.equal(button.type, 'Button'); assert.equal(button.children, 'Ver planos');
  button.onPress(); assert.deepEqual(pushed.at(-1), '/(psychologist)/account/billing');
});
test('pending permission never renders the editor or redirects prematurely', () => {
  assert.equal(render({ ready: false, canPersonalize: true }).type, 'View');
});
test('eligible accounts reuse the existing editor as a separate tab root', () => {
  const result = render({ ready: true, canPersonalize: true });
  assert.equal(result.type, 'SpaceEditor'); assert.equal(result.tabRoot, true);
});
test('space permission remains available when the eligible professional deactivates their branding', () => {
  const module = compile('../src/features/professional-space/model/use-professional-visual-theme.ts', {
    react: {}, 'expo-router': {}, '@/lib/api': {}, '@/providers/auth-provider': {},
    '@acolira/design-tokens': { defaultAccentPalette: { strong: '#365D4C', pressed: 'p', soft: 's', faint: 'f', border: 'b' } },
    '@/features/professional-space/model/professional-space': { paletteForTheme: () => ({ strong: 'custom', soft: 'soft' }) },
  });
  const inactive = module.resolveTheme('owner', { enabled: true, active: false });
  assert.equal(inactive.canPersonalize, true); assert.equal(inactive.strong, '#365D4C');
  assert.equal(module.resolveTheme('owner', { enabled: false, active: true }).canPersonalize, false);
  assert.equal(module.resolveTheme('owner', { enabled: true, active: true }).strong, 'custom');
});
