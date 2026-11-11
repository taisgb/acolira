import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const file = new URL('../src/features/patient/profile/model/email-change.ts', import.meta.url);
const exports = {};
const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
vm.runInNewContext(code, { exports });
const m = exports;

test('validação local: vazios, formato, igual ao atual e normalização', () => {
  const empty = m.validateEmailChange({ currentEmail: 'a@x.com', newEmail: '  ', password: '' });
  assert.equal(empty.valid, false); assert.ok(empty.errors.newEmail && empty.errors.password);
  assert.ok(m.validateEmailChange({ currentEmail: 'a@x.com', newEmail: 'sem-arroba', password: 'x' }).errors.newEmail);
  assert.ok(m.validateEmailChange({ currentEmail: 'a@x.com', newEmail: ' A@X.com ', password: 'x' }).errors.newEmail);
  const ok = m.validateEmailChange({ currentEmail: 'a@x.com', newEmail: ' Novo@Example.COM ', password: 'segredo' });
  assert.equal(ok.valid, true); assert.equal(ok.value.newEmail, 'novo@example.com');
  assert.ok(m.validateEmailChange({ currentEmail: 'a@x.com', newEmail: 'a'.repeat(250) + '@x.com', password: 'x' }).errors.newEmail);
});

test('mapeamento de respostas da API para mensagens', () => {
  const d = (e) => m.describeEmailChangeFailure(e);
  assert.equal(d({ status: 401, code: 'INVALID_CREDENTIALS' }).kind, 'password');
  assert.equal(d({ status: 401, code: 'AUTHENTICATION_REQUIRED' }).kind, 'session');
  assert.equal(d({ status: 429, code: 'RATE_LIMITED' }).kind, 'rate-limit');
  assert.equal(d({ status: 0, code: 'NETWORK_UNAVAILABLE' }).kind, 'offline');
  assert.equal(d({ status: 0, code: 'NETWORK_TIMEOUT' }).kind, 'offline');
  assert.equal(d({ status: 403, code: 'EMAIL_CHANGE_NOT_ALLOWED' }).kind, 'unavailable');
  assert.equal(d({ status: 500, code: 'INTERNAL_ERROR' }).kind, 'generic');
  assert.equal(d(null).kind, 'generic');
  for (const e of [{ status: 401, code: 'INVALID_CREDENTIALS' }, { status: 429 }, { status: 0 }, { status: 500 }]) assert.ok(d(e).message.length > 10);
});

test('mensagem de sucesso não enumera contas e informa as consequências', () => {
  assert.match(m.emailChangeSuccessMessage, /^Se o endereço puder ser usado/);
  assert.match(m.emailChangeSuccessMessage, /30 minutos/);
  assert.match(m.emailChangeSuccessMessage, /continua valendo/);
  assert.match(m.emailChangeSuccessDetails.join(' '), /entrar novamente em todos os dispositivos/);
  assert.match(m.emailChangeSuccessDetails.join(' '), /endereço antigo/);
  assert.doesNotMatch(m.emailChangeSuccessMessage, /já (está|existe)|ocupad|cadastrad/i);
});
