import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const file = new URL('../src/features/account/email-change/model/email-change.ts', import.meta.url);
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

// ---- Confirmação por link verificado ----
function compile(path, modules = {}) {
  const exp = {};
  const out = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(out, { exports: exp, URL, URLSearchParams, require(name) { assert.ok(name in modules, name); return modules[name]; } });
  return exp;
}
const HOST = 'app.acolira.com.br';
const links = compile('../src/lib/links.ts', { './environment': { mobileEnvironment: { linkHost: HOST } } });
const confirm = compile('../src/features/account/email-change/model/confirm.ts');
const pendingFile = '../src/features/account/email-change/model/pending-token.ts';
const tok = 'Ab_-'.repeat(10) + 'xyz'; // 43 caracteres base64url
assert.equal(tok.length, 43);

test('emailChangeTokenFromUrl aceita somente o link https verificado com token no fragmento', () => {
  assert.equal(links.emailChangeTokenFromUrl(`https://${HOST}/confirm-email-change#token=${tok}`), tok);
  assert.equal(links.emailChangeTokenFromUrl(`https://${HOST.toUpperCase()}/confirm-email-change#token=${tok}`), tok);
});

test('emailChangeTokenFromUrl rejeita qualquer desvio', () => {
  const bad = [
    `acolira://confirm-email-change#token=${tok}`,
    `acolira:///confirm-email-change#token=${tok}`,
    `http://${HOST}/confirm-email-change#token=${tok}`,
    `https://evil.example/confirm-email-change#token=${tok}`,
    `https://${HOST}.evil.example/confirm-email-change#token=${tok}`,
    `https://x${HOST}/confirm-email-change#token=${tok}`,
    `https://user@${HOST}/confirm-email-change#token=${tok}`,
    `https://user:pw@${HOST}/confirm-email-change#token=${tok}`,
    `https://${HOST}:8443/confirm-email-change#token=${tok}`,
    `https://${HOST}/confirm-email-change/#token=${tok}`,
    `https://${HOST}/confirm-email-change/extra#token=${tok}`,
    `https://${HOST}/confirm-email-changes#token=${tok}`,
    `https://${HOST}/accept-invitation#token=${tok}`,
    `https://${HOST}/confirm-email-change?token=${tok}`,
    `https://${HOST}/confirm-email-change`,
    `https://${HOST}/confirm-email-change#token=`,
    `https://${HOST}/confirm-email-change#token=${tok.slice(1)}`,
    `https://${HOST}/confirm-email-change#token=${tok}A`,
    `https://${HOST}/confirm-email-change#token=${'!'.repeat(43)}`,
    `https://${HOST}/confirm-email-change#token=${tok}&token=${tok}`,
    `https://${HOST}/confirm-email-change#other=${tok}`,
    'https://', 'not a url', '', null, undefined,
  ];
  for (const url of bad) assert.equal(links.emailChangeTokenFromUrl(url), null, String(url));
});

test('emailChangeTokenFromUrl ignora token da query mesmo com fragmento inválido', () => {
  assert.equal(links.emailChangeTokenFromUrl(`https://${HOST}/confirm-email-change?token=${tok}#token=curto`), null);
  assert.equal(links.emailChangeTokenFromUrl(`https://${HOST}/confirm-email-change?token=${tok}#token=${tok}`), tok);
});

test('mapeamento das respostas da confirmação', () => {
  const d = (e) => confirm.describeEmailChangeConfirmFailure(e);
  assert.equal(d({ status: 400, code: 'VALIDATION_ERROR' }).kind, 'invalid');
  assert.equal(d({ status: 400, code: 'ANYTHING' }).message, 'Este link não é válido ou expirou. Solicite a troca novamente.');
  assert.equal(d({ status: 400 }).keepToken, false);
  assert.equal(d({ status: 401, code: 'AUTHENTICATION_REQUIRED' }).kind, 'session');
  assert.equal(d({ status: 429, code: 'RATE_LIMITED' }).kind, 'rate-limit');
  assert.match(d({ status: 429 }).message, /Aguarde/);
  for (const e of [{ status: 0, code: 'NETWORK_UNAVAILABLE' }, { status: 0, code: 'NETWORK_TIMEOUT' }]) {
    const r = d(e); assert.equal(r.kind, 'offline'); assert.equal(r.keepToken, true);
  }
  assert.equal(d({ status: 500 }).kind, 'generic');
  assert.equal(d(null).kind, 'generic');
  assert.equal(d({ status: 429 }).keepToken && d({ status: 401 }).keepToken, true);
  assert.doesNotMatch(confirm.emailChangeInvalidLinkMessage, /expirad[oa]s? ou|outra conta|já foi usado/);
  assert.match(confirm.emailChangeConfirmDetails.join(' '), /todas as sessões/);
});

test('token em memória: sem persistência, sem log, sem exibição, sem parâmetro de rota', () => {
  const store = compile(pendingFile, { '@/lib/links': links });
  assert.equal(store.acceptEmailChangeUrl(`https://evil.example/confirm-email-change#token=${tok}`), false);
  assert.equal(store.getPendingEmailChangeToken(), null);
  let notified = 0; const off = store.subscribePendingEmailChangeToken(() => notified++);
  assert.equal(store.acceptEmailChangeUrl(`https://${HOST}/confirm-email-change#token=${tok}`), true);
  assert.equal(store.getPendingEmailChangeToken(), tok); assert.equal(notified, 1);
  store.clearPendingEmailChangeToken();
  assert.equal(store.getPendingEmailChangeToken(), null);
  // URL inicial antiga reentregue após o uso não reativa o token.
  assert.equal(store.acceptEmailChangeUrl(`https://${HOST}/confirm-email-change#token=${tok}`), false);
  assert.equal(store.getPendingEmailChangeToken(), null);
  off();
  const sources = [pendingFile, '../src/features/account/email-change/model/confirm.ts', '../src/features/account/email-change/screens/ConfirmEmailChangeScreen.tsx', '../app/confirm-email-change.tsx']
    .map((f) => readFileSync(new URL(f, import.meta.url), 'utf8'));
  const linksSource = readFileSync(new URL('../src/lib/links.ts', import.meta.url), 'utf8').split('emailChangeTokenPattern')[1] ?? '';
  for (const src of [...sources, linksSource]) {
    assert.doesNotMatch(src, /console\./);
    assert.doesNotMatch(src, /AsyncStorage|SecureStore|writeDeviceSecret|device-storage|pending-actions/);
  }
  const screen = sources[2];
  assert.doesNotMatch(screen, /useLocalSearchParams|router\.(push|replace)\([^)]*token/);
  assert.doesNotMatch(screen, /<Text[^>]*>\s*\{(token|current)\}/);
  assert.doesNotMatch(screen, /openURL|openBrowser/);
});

test('confirmação exige toque explícito e a API só é chamada em confirm()', () => {
  const screen = readFileSync(new URL('../src/features/account/email-change/screens/ConfirmEmailChangeScreen.tsx', import.meta.url), 'utf8');
  assert.equal(screen.match(/\/me\/email-change\/confirm/g)?.length, 1);
  assert.match(screen, /async function confirm\(\)/);
  assert.match(screen, /onPress=\{\(\) => void confirm\(\)\}/);
  assert.doesNotMatch(screen.split('useEffect')[1].split('}, []);')[0], /api\(/);
});

test('configuração: app.config, app.json e entrada da psicóloga', () => {
  const cfg = readFileSync(new URL('../app.config.ts', import.meta.url), 'utf8');
  assert.match(cfg, /path: "\/confirm-email-change"/);
  assert.match(cfg, /autoVerify: true/);
  const json = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  for (const f of json.expo.android.intentFilters) assert.ok(f.data.some((d) => d.scheme === 'https' && d.path === '/confirm-email-change'));
  const profile = readFileSync(new URL('../src/features/professional/profile/screens/ProfessionalProfileScreen.tsx', import.meta.url), 'utf8');
  assert.match(profile, /title="Alterar e-mail"/);
  assert.match(profile, /\/\(psychologist\)\/email-change/);
  const prof = readFileSync(new URL('../src/features/professional/profile/screens/ProfessionalEmailChangeScreen.tsx', import.meta.url), 'utf8');
  assert.match(prof, /useProfessionalVisualTheme/);
});
