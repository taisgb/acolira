// Verificação externa do staging (sem credenciais, sem dados): HTTPS, HSTS, CSP com nonce
// distinto por requisição, ausência de unsafe-inline/unsafe-eval, cache de documentos,
// redirecionamento HTTP→HTTPS e readiness da API. Sai com código 1 em qualquer falha.
const web = process.env.STAGING_WEB_URL, api = process.env.STAGING_API_URL;
if (!web?.startsWith('https://') || !api?.startsWith('https://')) { console.error('STAGING_WEB_URL/STAGING_API_URL https obrigatórias'); process.exit(1); }
const failures = [];
const check = (ok, name) => { console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}`); if (!ok) failures.push(name); };
const get = (url, init) => fetch(url, { redirect: 'manual', ...init });

const a = await get(web + '/'), b = await get(web + '/');
const csp = r => r.headers.get('content-security-policy') ?? '';
const nonce = r => /'nonce-([^']+)'/.exec(csp(r))?.[1];
check(a.status < 500, `web responde (${a.status})`);
check(Boolean(nonce(a)) && nonce(a) !== nonce(b), 'CSP aplicada com nonce diferente por requisição');
check(!/unsafe-inline|unsafe-eval/.test(/script-src[^;]*/.exec(csp(a))?.[0] ?? 'x'), 'script-src sem unsafe-inline/unsafe-eval');
check(Boolean(csp(a)), 'CSP em modo de aplicação (não só Report-Only)');
check(/max-age=\d+/.test(a.headers.get('strict-transport-security') ?? ''), 'HSTS emitido');
check(/no-store/.test(a.headers.get('cache-control') ?? ''), 'documento HTML com no-store');
const http = await get(web.replace('https://', 'http://') + '/').catch(() => null);
check(!http || [301, 302, 307, 308].includes(http.status), 'HTTP redireciona para HTTPS');

const live = await get(api + '/api/v1/health/live');
check(live.ok, `API live (${live.status})`);
const ready = await get(api + '/api/v1/health/ready');
check(ready.ok, `API ready: banco, segurança RLS/roles e storage privado (${ready.status})`);
const body = await ready.text();
check(!/password|secret|postgres(ql)?:\/\//i.test(body), 'readiness sem detalhes internos');

if (failures.length) { console.error(`${failures.length} falha(s)`); process.exit(1); }
