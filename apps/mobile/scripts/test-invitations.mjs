import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const modelFile = new URL('../src/features/professional/invitations/model/invitation-form.ts', import.meta.url);
const sheetFile = new URL('../src/features/professional/invitations/components/InvitePatientSheet.tsx', import.meta.url);
function compile(file, modules = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, Error, AbortController, require(name) { assert.ok(name in modules, name); return modules[name]; } });
  return exports;
}
const model = compile(modelFile);
test('recipient fields validate and normalize without inventing names', () => {
  const empty = model.validateInvitationForm({ firstName: '', lastName: '', email: 'invalid' });
  assert.equal(empty.valid, false); assert.equal(Object.keys(empty.errors).length, 3);
  const good = model.validateInvitationForm({ firstName: ' Ana Clara ', lastName: ' D’Ávila Souza ', email: ' ANA@example.test ' });
  assert.equal(good.valid, true); assert.equal(good.value.email, 'ana@example.test'); assert.equal(good.value.lastName, 'D’Ávila Souza');
  for (const input of [{ firstName: 'A'.repeat(50), lastName: 'B'.repeat(50), email: 'a@example.test' }, { firstName: 'Ana\nClara', lastName: 'Souza', email: 'a@example.test' }, { firstName: 'Ana', lastName: 'Souza', email: 'a@example.test\nother@test.com' }]) assert.equal(model.validateInvitationForm(input).valid, false);
});

function nodes(tree) {
  if (tree == null || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.children)];
}
function sheet(api) {
  let cursor = 0, effects = [], calls = { sent: 0, closed: 0, keyboard: 0 };
  const cells = [];
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial; return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return cells[i] ??= { current: initial }; },
    useEffect(effect, deps) { const i = cursor++; if (!cells[i] || deps.some((value, k) => value !== cells[i][k])) { cells[i] = deps; effects.push(effect); } },
  };
  const jsx = (type, props) => ({ type, ...props });
  const rn = { ...Object.fromEntries(['KeyboardAvoidingView', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map(n => [n, n])), Keyboard: { dismiss() { calls.keyboard++; }, addListener() { return { remove() {} }; } }, Platform: { OS: 'android' }, StyleSheet: { create: value => value, absoluteFill: {} }, useWindowDimensions: () => ({ height: 800 }) };
  const Component = compile(sheetFile, {
    react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': rn,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) },
    '@expo/vector-icons/Ionicons': { default: 'Ionicons' }, '@/lib/api': { api },
    '@/shared/ui': { Button: 'Button', ErrorText: 'ErrorText', uiStyles: {} }, '@/theme/tokens': { colors: {}, radius: {} },
    '../model/invitation-form': model,
  }).InvitePatientSheet;
  const props = { visible: true, accent: '#70566E', initial: { firstName: ' Ana ', lastName: ' Souza ', email: ' ANA@example.test ' }, onClose() { calls.closed++; }, onSent() { calls.sent++; } };
  function render() { cursor = 0; effects = []; const tree = Component(props); for (const effect of effects) effect(); return tree; }
  render();
  return { render, calls, props };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('multiple taps send once and only confirmed creation can close and refresh the parent', async () => {
  let resolve, count = 0, payload;
  const pending = new Promise(done => { resolve = done; });
  const h = sheet(async (_path, init) => { count++; payload = JSON.parse(init.body); return pending; });
  const tree = h.render(), send = nodes(tree).find(n => n.type === 'Button');
  send.onPress(); send.onPress(); tree.onRequestClose();
  assert.equal(count, 1); assert.equal(h.calls.sent, 0); assert.equal(h.calls.closed, 0);
  assert.deepEqual(payload, { firstName: 'Ana', lastName: 'Souza', email: 'ana@example.test' });
  assert.equal(nodes(h.render()).find(n => n.type === 'Button').disabled, true);
  resolve({ id: 'confirmed-id' }); await settle(); assert.equal(h.calls.sent, 1);
});
test('duplicate rejection keeps the sheet and entered fields, with a useful error', async () => {
  const h = sheet(async () => { throw { code: 'INVITATION_ALREADY_PENDING' }; });
  nodes(h.render()).find(n => n.type === 'Button').onPress(); await settle();
  const tree = h.render(); assert.equal(h.calls.sent, 0); assert.equal(h.calls.closed, 0);
  assert.match(nodes(tree).find(n => n.type === 'ErrorText').message, /convite pendente/);
  assert.equal(nodes(tree).find(n => n.type === 'TextInput' && n.accessibilityLabel === 'Nome').value, ' Ana ');
  tree.onRequestClose(); assert.equal(h.calls.closed, 1);
});
test('an incomplete API response cannot dismiss the sheet or refresh the list', async () => {
  const h = sheet(async () => ({}));
  nodes(h.render()).find(n => n.type === 'Button').onPress(); await settle();
  assert.equal(h.calls.sent, 0); assert.match(nodes(h.render()).find(n => n.type === 'ErrorText').message, /não foi confirmado/);
});

for (const [code, expected] of [
  ['PATIENT_LIMIT_REACHED', /limite de pacientes/],
  ['SUBSCRIPTION_INACTIVE', /assinatura/],
  ['EMAIL_NOT_VERIFIED', /Confirme o e-mail/],
  ['RATE_LIMITED', /muitas tentativas/],
  ['INVITATION_INVALID_EMAIL', /e-mail do paciente/],
  ['VALIDATION_ERROR', /VALIDATION_ERROR/],
  ['FUTURE_DOMAIN_ERROR', /FUTURE_DOMAIN_ERROR/],
]) {
  test(`the sheet shows the real ${code} error and retains the form`, async () => {
    const h = sheet(async () => { throw { code, message: 'PRIVATE-RAW-SERVER-MESSAGE' }; });
    nodes(h.render()).find(n => n.type === 'Button').onPress(); await settle();
    const tree = h.render(), message = nodes(tree).find(n => n.type === 'ErrorText').message;
    assert.match(message, expected); assert.doesNotMatch(message, /PRIVATE-RAW-SERVER-MESSAGE/);
    assert.equal(h.calls.sent, 0); assert.equal(h.calls.closed, 0);
    assert.equal(nodes(tree).find(n => n.type === 'TextInput' && n.accessibilityLabel === 'Nome').value, ' Ana ');
    assert.equal(nodes(tree).find(n => n.type === 'Button').disabled, false);
  });
}
test('legacy validation errors do not falsely blame valid fields or pretend to be a patient limit', () => {
  const message = model.invitationError({ code: 'VALIDATION_ERROR' });
  assert.match(message, /VALIDATION_ERROR/); assert.match(message, /servidor.*atualizado/);
  assert.doesNotMatch(message, /Confira o nome|limite de pacientes/);
  assert.doesNotMatch(model.invitationError({ code: 'SELECT secret@example.test', message: 'SECRET' }), /secret@example|SECRET/);
});
