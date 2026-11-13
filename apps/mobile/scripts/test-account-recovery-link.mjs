import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const file = new URL('../src/features/auth/model/account-recovery-link.ts', import.meta.url);
const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports });

test('abre a página web de recuperação em HTTPS, sem token e sem deep link novo', () => {
  assert.equal(exports.accountRecoveryUrl('app.acolira.com.br'), 'https://app.acolira.com.br/recuperar-conta');
  assert.throws(() => exports.accountRecoveryUrl('evil.example/path?x=1'));
  assert.equal(exports.ACCOUNT_RECOVERY_LINK_LABEL, 'Recuperar conta encerrada');
});

test('a tela de login usa o rótulo e o app não declara a nova rota como link universal', () => {
  const login = readFileSync(new URL('../src/features/auth/screens/LoginScreen.tsx', import.meta.url), 'utf8');
  assert.match(login, /ACCOUNT_RECOVERY_LINK_LABEL/);
  assert.match(login, /Linking\.openURL\(accountRecoveryUrl/);
  const config = readFileSync(new URL('../app.config.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(config, /recuperar-conta/);
});
