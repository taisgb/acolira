import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices, type CareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { assertDatabaseSecurity, assertDatabaseSecurityInvariants } from '../../src/infrastructure/database/security.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { calendarDay, startOfLocalDayMs } from '../../src/modules/care/home-focus-rules.js';
import type { Identity } from '../../src/security/authentication.js';
import { createTestDatabase, migrationDirectory, rollbackThroughMigration } from './helpers/database.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' });
const crypto = new CryptoService(new LocalKeyProvider(new Map([['test', randomBytes(32)]]), 'test'));
const SP = 'America/Sao_Paulo', MAO = 'America/Manaus', LIS = 'Europe/Lisbon';
let db: Awaited<ReturnType<typeof createTestDatabase>>, auth: AuthService, care: CareServices, app: Awaited<ReturnType<typeof buildApp>>;
type Person = { id: string; identity: Identity; token: string };
beforeAll(async () => {
  db = await createTestDatabase();
  auth = await AuthService.create(db.runtime, loadAuthConfig({ JWT_SECRET_BASE64: randomBytes(32).toString('base64') }));
  care = createCareServices(db.runtime, config, crypto, { async send() {} });
  app = await buildApp(config, { auth, care, checkDatabase: async () => {} });
});
afterAll(async () => { await app?.close(); await db?.close(); });
async function person(role: 'PATIENT' | 'PSYCHOLOGIST', displayName = 'Pessoa'): Promise<Person> {
  const email = `${v7()}@example.com`, password = randomBytes(24).toString('hex');
  await auth.register({ email, password, role, displayName });
  const pair = await auth.login(email, password);
  const verified = await auth.authenticate(`Bearer ${pair.accessToken}`);
  const identity = { ...verified.identity, sessionId: verified.sessionId };
  await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1', [identity.userId]);
  if (role === 'PSYCHOLOGIST') await care.entitlements.requireAccess(identity);
  return { id: identity.userId, identity, token: pair.accessToken };
}
const hdr = (p: Person) => ({ authorization: `Bearer ${p.token}` });
const put = (p: Person, payload: unknown) => app.inject({ method: 'PUT', url: '/api/v1/me/time-zone', headers: hdr(p), payload: payload as object });
const del = (p: Person) => app.inject({ method: 'DELETE', url: '/api/v1/me/time-zone', headers: hdr(p) });
const me = async (p: Person) => (await app.inject({ url: '/api/v1/me', headers: hdr(p) })).json();
const stored = async (p: Person) => (await db.admin.query('SELECT time_zone,time_zone_source FROM app.users WHERE id=$1', [p.id])).rows[0] as { time_zone: string | null; time_zone_source: string | null };
const rpc = (p: Person, tz: string, source: string) => withIdentity(db.runtime, p.identity, c => c.query('SELECT * FROM care_api.set_own_time_zone($1,$2)', [tz, source]));
let emotionId = '';
const record = (p: Person, extra: object = {}) => app.inject({ method: 'POST', url: '/api/v1/emotional-records', headers: hdr(p), payload: { emotionId, intensity: 3, occurredAt: new Date(Date.now() - 60000).toISOString(), contextTags: ['WORK'], ...extra } });
const row = async (id: string) => (await db.admin.query('SELECT time_zone,local_date::text AS local_date,occurred_at,updated_at FROM app.emotional_records WHERE id=$1', [id])).rows[0] as { time_zone: string | null; local_date: string | null; occurred_at: Date; updated_at: Date };
/** Insere diretamente (como linhas antigas ou fixtures) respeitando o esquema atual. */
async function insertRaw(patientId: string, occurredAt: Date | string, zone: string | null) {
  const id = v7();
  await db.admin.query(`INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at,context_tags,context_analysis_allowed${zone ? ',time_zone' : ''}) VALUES($1,$2,$3,3,$4,ARRAY['WORK'],true${zone ? ',$5' : ''})`, zone ? [id, patientId, emotionId, occurredAt, zone] : [id, patientId, emotionId, occurredAt]);
  return id;
}
async function link(psych: Person, patient: Person, daysAgo = 40) {
  await db.admin.query(`INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from)
    VALUES($1,$2,$3,'ACTIVE',now()-($4||' days')::interval,now()-($4||' days')::interval)`, [v7(), psych.id, patient.id, String(daysAgo)]);
}
beforeAll(async () => { emotionId = (await db.admin.query('SELECT id FROM app.emotions WHERE is_active LIMIT 1')).rows[0].id; });

describe.sequential('fuso do usuário: endpoint e validação', () => {
  it('PUT aceita fusos válidos e devolve o estado; GET /me expõe o próprio fuso', async () => {
    const p = await person('PATIENT');
    expect(await me(p)).toMatchObject({ timeZone: null, timeZoneSource: null });
    for (const zone of [SP, MAO, LIS, 'UTC', 'America/Noronha']) {
      const r = await put(p, { timeZone: zone, source: 'MANUAL' });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toEqual({ timeZone: zone, source: 'MANUAL' });
    }
    expect(await me(p)).toMatchObject({ timeZone: 'America/Noronha', timeZoneSource: 'MANUAL' });
    const psych = await person('PSYCHOLOGIST');
    expect((await put(psych, { timeZone: LIS, source: 'DEVICE' })).statusCode).toBe(200);
    expect(await me(psych)).toMatchObject({ timeZone: LIS, timeZoneSource: 'DEVICE' });
  });
  it.each(['BRT', '-03:00', '-03', 'UTC-3', 'GMT', 'Etc/GMT+3', 'Mars/Olympus', 'america/sao_paulo', '', 'a'.repeat(200)])('PUT rejeita %s com 400 sem gravar', async zone => {
    const p = await person('PATIENT');
    const r = await put(p, { timeZone: zone, source: 'MANUAL' });
    expect(r.statusCode, r.body).toBe(400);
    expect(await stored(p)).toEqual({ time_zone: null, time_zone_source: null });
  });
  it('corpo estrito e autenticação obrigatória', async () => {
    const p = await person('PATIENT');
    expect((await put(p, { timeZone: SP, source: 'AUTO' })).statusCode).toBe(400);
    expect((await put(p, { timeZone: SP, source: 'MANUAL', extra: 1 })).statusCode).toBe(400);
    expect((await put(p, { timeZone: SP })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/v1/me/time-zone', payload: { timeZone: SP, source: 'MANUAL' } })).statusCode).toBe(401);
  });
  it('o banco rejeita valores inválidos mesmo chamando a função diretamente', async () => {
    const p = await person('PATIENT');
    for (const zone of ['BRT', '-03:00', 'UTC-3', 'Etc/GMT+3', 'Mars/Olympus', 'america/sao_paulo', 'EST5EDT', 'a'.repeat(200)])
      await expect(rpc(p, zone, 'MANUAL'), zone).rejects.toMatchObject({ code: '22023' });
    await expect(rpc(p, SP, 'AUTO')).rejects.toMatchObject({ code: '22023' });
    expect(await stored(p)).toEqual({ time_zone: null, time_zone_source: null });
    // constraint/trigger valem também para o dono do esquema
    await expect(db.admin.query("UPDATE app.users SET time_zone='BRT',time_zone_source='MANUAL' WHERE id=$1", [p.id])).rejects.toMatchObject({ code: '22023' });
    await expect(db.admin.query("UPDATE app.users SET time_zone='America/Manaus' WHERE id=$1", [p.id])).rejects.toMatchObject({ code: '23514' });
    await expect(db.admin.query("UPDATE app.users SET time_zone_source='DEVICE' WHERE id=$1", [p.id])).rejects.toMatchObject({ code: '23514' });
  });
});

describe.sequential('fuso do usuário: origem, isolamento e auditoria', () => {
  it('DEVICE não sobrescreve MANUAL; MANUAL sobrescreve DEVICE; voltar ao automático', async () => {
    const p = await person('PATIENT');
    expect((await put(p, { timeZone: SP, source: 'DEVICE' })).json()).toEqual({ timeZone: SP, source: 'DEVICE' });
    expect((await put(p, { timeZone: MAO, source: 'DEVICE' })).json()).toEqual({ timeZone: MAO, source: 'DEVICE' });
    expect((await put(p, { timeZone: LIS, source: 'MANUAL' })).json()).toEqual({ timeZone: LIS, source: 'MANUAL' });
    expect((await put(p, { timeZone: SP, source: 'DEVICE' })).json()).toEqual({ timeZone: LIS, source: 'MANUAL' });
    expect(await stored(p)).toEqual({ time_zone: LIS, time_zone_source: 'MANUAL' });
    expect((await put(p, { timeZone: MAO, source: 'MANUAL' })).json()).toEqual({ timeZone: MAO, source: 'MANUAL' });
    expect((await del(p)).statusCode).toBe(204);
    expect(await stored(p)).toEqual({ time_zone: null, time_zone_source: null });
    expect((await del(p)).statusCode).toBe(204);
    expect((await put(p, { timeZone: SP, source: 'DEVICE' })).json()).toEqual({ timeZone: SP, source: 'DEVICE' });
  });
  it('registra auditoria sem dado sensível, só quando muda', async () => {
    const p = await person('PATIENT');
    await put(p, { timeZone: SP, source: 'DEVICE' });
    await put(p, { timeZone: SP, source: 'DEVICE' });
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    await del(p);
    const logs = (await db.admin.query("SELECT action,metadata_safe,resource_id FROM app.audit_logs WHERE actor_user_id=$1 AND action LIKE 'TIME_ZONE%' ORDER BY created_at,id", [p.id])).rows;
    expect(logs.map(l => l.action)).toEqual(['TIME_ZONE_CHANGED', 'TIME_ZONE_CHANGED', 'TIME_ZONE_CLEARED']);
    expect(logs.every(l => JSON.stringify(l.metadata_safe) === '{}' && l.resource_id === p.id)).toBe(true);
  });
  it('um usuário não altera o fuso de outro; a psicóloga não altera o do paciente', async () => {
    const a = await person('PATIENT'), b = await person('PATIENT'), psych = await person('PSYCHOLOGIST');
    await link(psych, b);
    await put(b, { timeZone: MAO, source: 'MANUAL' });
    await put(a, { timeZone: LIS, source: 'MANUAL' });
    await put(psych, { timeZone: SP, source: 'MANUAL' });
    await del(a);
    expect(await stored(b)).toEqual({ time_zone: MAO, time_zone_source: 'MANUAL' });
    expect(await stored(psych)).toEqual({ time_zone: SP, time_zone_source: 'MANUAL' });
    // Escrita direta pelo runtime é negada (somente a função SECURITY DEFINER grava).
    await expect(withIdentity(db.runtime, a.identity, c => c.query("UPDATE app.users SET time_zone='UTC',time_zone_source='MANUAL' WHERE id=$1", [a.id]))).rejects.toMatchObject({ code: '42501' });
    await expect(withIdentity(db.runtime, psych.identity, c => c.query("UPDATE app.users SET time_zone='UTC',time_zone_source='MANUAL' WHERE id=$1", [b.id]))).rejects.toMatchObject({ code: '42501' });
    await expect(withIdentity(db.runtime, psych.identity, c => c.query("UPDATE app.users SET time_zone=NULL WHERE id=$1", [b.id]))).rejects.toMatchObject({ code: '42501' });
    // A psicóloga não lê o fuso do paciente nem por SQL direto (RLS) nem por /me do paciente.
    const direct = await withIdentity(db.runtime, psych.identity, c => c.query('SELECT time_zone FROM app.users WHERE id=$1', [b.id]));
    expect(direct.rowCount).toBe(0);
    const unlinked = await person('PSYCHOLOGIST');
    expect((await withIdentity(db.runtime, unlinked.identity, c => c.query('SELECT care_api.patient_time_zone($1) AS tz', [b.id]))).rows[0].tz).toBeNull();
    expect((await withIdentity(db.runtime, psych.identity, c => c.query('SELECT care_api.patient_time_zone($1) AS tz', [b.id]))).rows[0].tz).toBe(MAO);
    // Sem coluna gravável pelo runtime em emotional_records.
    const rid = await insertRaw(a.id, new Date(Date.now() - 60000), SP);
    await expect(withIdentity(db.runtime, a.identity, c => c.query("UPDATE app.emotional_records SET time_zone='UTC' WHERE id=$1", [rid]))).rejects.toMatchObject({ code: '42501' });
    await expect(withIdentity(db.runtime, a.identity, c => c.query("UPDATE app.emotional_records SET local_date='2020-01-01' WHERE id=$1", [rid]))).rejects.toMatchObject({ code: '42501' });
    await expect(withIdentity(db.runtime, a.identity, c => c.query("UPDATE app.emotional_records SET occurred_at=now() WHERE id=$1", [rid]))).rejects.toMatchObject({ code: '42501' });
  });
  it('resposta da psicóloga sobre pacientes não contém o fuso do paciente', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Bia');
    await link(psych, patient);
    await put(patient, { timeZone: 'America/Noronha', source: 'MANUAL' });
    await insertRaw(patient.id, new Date(Date.now() - 60000), 'America/Noronha');
    for (const url of ['/api/v1/psychologist/home-focus', '/api/v1/psychologist/patients/overview', `/api/v1/psychologist/patients/${patient.id}/emotional-records`]) {
      const r = await app.inject({ url, headers: hdr(psych) });
      expect(r.statusCode, url + r.body).toBeLessThan(500);
      expect(r.body, url).not.toMatch(/Noronha|timeZone|time_zone|localDate|local_date/);
    }
  });
});

describe.sequential('registros novos gravam fuso e data local', () => {
  it('usa o fuso armazenado do paciente e calcula local_date perto da meia-noite local', async () => {
    const p = await person('PATIENT');
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    // 03:30Z = 23h30 de 09/11 em Manaus (UTC-4)
    const a = await record(p, { occurredAt: '2026-11-10T03:30:00Z' });
    expect(a.statusCode, a.body).toBe(201);
    expect(await row(a.json().id)).toMatchObject({ time_zone: MAO, local_date: '2026-11-09' });
    // 04:10Z = 00h10 de 10/11 em Manaus
    const b = await record(p, { occurredAt: '2026-11-10T04:10:00Z' });
    expect(await row(b.json().id)).toMatchObject({ time_zone: MAO, local_date: '2026-11-10' });
    expect(a.json()).not.toHaveProperty('timeZone');
  });
  it('fuso informado no corpo prevalece (inclusive offline); inválido é 400', async () => {
    const p = await person('PATIENT');
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    const a = await record(p, { occurredAt: '2026-11-10T03:30:00Z', timeZone: LIS, clientGeneratedId: v7(), operationId: v7() });
    expect(a.statusCode, a.body).toBe(201);
    expect(await row(a.json().id)).toMatchObject({ time_zone: LIS, local_date: '2026-11-10' });
    for (const zone of ['BRT', '-03:00', 'Mars/Olympus', 'x'.repeat(100)]) expect((await record(p, { timeZone: zone })).statusCode, zone).toBe(400);
  });
  it('reenvio idempotente (offline) devolve o mesmo registro sem reescrever o fuso', async () => {
    const p = await person('PATIENT');
    const payload = { occurredAt: '2026-11-10T03:30:00Z', timeZone: MAO, clientGeneratedId: v7(), operationId: v7() };
    const a = await record(p, payload), again = await record(p, payload);
    expect([a.statusCode, again.statusCode]).toEqual([201, 201]);
    expect(again.json().id).toBe(a.json().id);
    expect(await row(a.json().id)).toMatchObject({ time_zone: MAO, local_date: '2026-11-09' });
    expect((await record(p, { ...payload, timeZone: LIS })).statusCode).toBe(409);
  });
  it('sem fuso armazenado nem informado grava o fallback da aplicação', async () => {
    const p = await person('PATIENT');
    const a = await record(p, { occurredAt: '2026-11-10T02:30:00Z' }); // 23h30 de 09/11 em São Paulo
    expect(a.statusCode, a.body).toBe(201);
    expect(await row(a.json().id)).toMatchObject({ time_zone: config.ACTIVITY_TIME_ZONE, local_date: '2026-11-09' });
    expect(config.ACTIVITY_TIME_ZONE).toBe(SP);
  });
  it('o banco valida e calcula mesmo em inserção direta; pareamento nulo/preenchido', async () => {
    const p = await person('PATIENT');
    await expect(insertRaw(p.id, new Date(Date.now() - 60000), 'BRT')).rejects.toMatchObject({ code: '22023' });
    const id = await insertRaw(p.id, '2026-11-10T03:30:00Z', SP);
    expect(await row(id)).toMatchObject({ time_zone: SP, local_date: '2026-11-10' });
    const legacy = await insertRaw(p.id, '2026-11-10T03:30:00Z', null);
    expect(await row(legacy)).toMatchObject({ time_zone: null, local_date: null });
    await expect(db.admin.query("UPDATE app.emotional_records SET local_date='2026-01-01' WHERE id=$1", [legacy])).rejects.toMatchObject({ code: '23514' });
    await expect(db.admin.query("UPDATE app.emotional_records SET local_date=NULL WHERE id=$1", [id])).rejects.toMatchObject({ code: '23514' });
  });
});

describe.sequential('preservação do histórico', () => {
  it('registros antigos ficam nulos, usam o fallback e não mudam quando o paciente troca de fuso', async () => {
    const p = await person('PATIENT');
    const legacy = await insertRaw(p.id, '2026-11-10T02:30:00Z', null);
    await put(p, { timeZone: LIS, source: 'MANUAL' });
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    expect(await row(legacy)).toMatchObject({ time_zone: null, local_date: null });
    const day = (await db.admin.query("SELECT COALESCE(local_date,(occurred_at AT TIME ZONE $2::text)::date)::text AS d FROM app.emotional_records WHERE id=$1", [legacy, SP])).rows[0].d;
    expect(day).toBe('2026-11-09');
  });
  it('registro novo mantém a data local depois da mudança de fuso; edição recalcula com o fuso do registro', async () => {
    const p = await person('PATIENT');
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    const created = (await record(p, { occurredAt: '2026-11-10T03:30:00Z' })).json().id;
    expect(await row(created)).toMatchObject({ time_zone: MAO, local_date: '2026-11-09' });
    await put(p, { timeZone: LIS, source: 'MANUAL' });
    expect(await row(created)).toMatchObject({ time_zone: MAO, local_date: '2026-11-09' });
    // editar occurred_at (somente o dono do esquema) recalcula com o fuso JÁ gravado no registro (Manaus), não o atual (Lisboa)
    await db.admin.query("UPDATE app.emotional_records SET occurred_at='2026-11-08T03:30:00Z' WHERE id=$1", [created]);
    expect(await row(created)).toMatchObject({ time_zone: MAO, local_date: '2026-11-07' });
    // registro antigo editado continua nulo
    const legacy = await insertRaw(p.id, '2026-11-10T03:30:00Z', null);
    await db.admin.query("UPDATE app.emotional_records SET occurred_at='2026-11-08T03:30:00Z' WHERE id=$1", [legacy]);
    expect(await row(legacy)).toMatchObject({ time_zone: null, local_date: null });
    // novo registro depois da troca usa o novo fuso
    const next = (await record(p, { occurredAt: '2026-11-10T03:30:00Z' })).json().id;
    expect(await row(next)).toMatchObject({ time_zone: LIS, local_date: '2026-11-10' });
    // edição pela API (PATCH) não toca fuso nem data local
    const current = await app.inject({ url: `/api/v1/emotional-records/${created}`, headers: hdr(p) });
    const patched = await app.inject({ method: 'PATCH', url: `/api/v1/emotional-records/${created}`, headers: hdr(p), payload: { expectedVersion: current.json().version, intensity: 4 } });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(await row(created)).toMatchObject({ time_zone: MAO, local_date: '2026-11-07' });
  });
});

describe.sequential('Home da psicóloga e lista de pacientes por fuso do paciente', () => {
  const list = (psych: Person) => care.patientList.list(psych.identity, { limit: 50, offset: 0, search: '', activity: 'ALL', sort: 'NAME' });
  it('contagem diária da lista usa o dia local gravado; legado usa o fallback', async () => {
    const psych = await person('PSYCHOLOGIST'), maoPatient = await person('PATIENT', 'Aaa'), spPatient = await person('PATIENT', 'Bbb');
    await link(psych, maoPatient); await link(psych, spPatient);
    await put(maoPatient, { timeZone: MAO, source: 'MANUAL' });
    // 23h30 de ontem em Manaus (00h30 de hoje em São Paulo): pertence a ONTEM para a paciente de Manaus
    const yesterday23h30 = new Date(startOfLocalDayMs(Date.now(), MAO) - 30 * 60000);
    await insertRaw(maoPatient.id, yesterday23h30, MAO);
    // mesmo instante, registro antigo (sem fuso) de outra paciente: dia do fallback (São Paulo)
    await insertRaw(spPatient.id, yesterday23h30, null);
    const result = await list(psych);
    const byName = (n: string) => result.patients.find(x => x.displayName === n)!;
    const mao = byName('Aaa'), sp = byName('Bbb');
    expect(mao.dailyCounts.reduce((a, b) => a + b, 0)).toBe(1);
    const maoToday = calendarDay(Date.now(), MAO), maoYesterday = calendarDay(Date.parse(`${maoToday}T12:00:00Z`) - 86400000, 'UTC');
    expect(maoYesterday).toBe(calendarDay(yesterday23h30, MAO));
    expect(mao.dailyCounts[5]).toBe(1); // ontem local de Manaus
    expect(mao.dailyCounts[6]).toBe(0);
    // legado: o dia é o do fallback; o "hoje" do paciente sem fuso também é o do fallback
    const spDay = calendarDay(yesterday23h30, SP), spToday = calendarDay(Date.now(), SP);
    const spIndex = 6 - Math.round((Date.parse(spToday) - Date.parse(spDay)) / 86400000);
    expect(sp.dailyCounts[spIndex]).toBe(1);
    expect(JSON.stringify(result)).not.toMatch(/Manaus|timeZone|time_zone/);
  });
  it('paciente ativo hoje no próprio fuso não aparece como inativo (fuso distante do fallback)', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Longe'), idle = await person('PATIENT', 'Parada');
    await link(psych, patient); await link(psych, idle);
    // Escolhe o fuso cujo "hoje" difere do do fallback neste instante.
    const far = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].find(z => calendarDay(Date.now(), z) !== calendarDay(Date.now(), SP))!;
    expect(far).toBeTruthy();
    await put(patient, { timeZone: far, source: 'MANUAL' });
    await insertRaw(patient.id, new Date(Date.now() - 60000), far);
    const focus = await care.homeFocus.overview(psych.identity, 'ADVANCED', true);
    const names = focus.inactive.patients.map(x => x.displayName);
    expect(names).not.toContain('Longe');
    expect(names).toContain('Parada');
    expect(JSON.stringify(focus)).not.toMatch(/Kiritimati|Pago_Pago|timeZone|time_zone/);
    const overview = await list(psych);
    const longe = overview.patients.find(x => x.displayName === 'Longe')!;
    expect(longe.dailyCounts[6]).toBe(1);
  });
  it('janelas por paciente: registros em dias locais distintos contam como dias distintos', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Janela');
    await link(psych, patient, 60);
    await put(patient, { timeZone: MAO, source: 'MANUAL' });
    // 23h30 e 00h10 locais de Manaus em dois dias consecutivos (há 3 e 2 dias): 2 dias distintos na janela atual,
    // mesmo que em São Paulo/UTC os instantes caíssem em outros dias.
    const day = (offset: number) => startOfLocalDayMs(Date.now(), MAO, -offset);
    await insertRaw(patient.id, new Date(day(3) - 30 * 60000), MAO); // 23h30 do dia -4
    await insertRaw(patient.id, new Date(day(3) + 10 * 60000), MAO); // 00h10 do dia -3
    const focus = await care.homeFocus.overview(psych.identity, 'ADVANCED', true);
    expect(focus.coverage.recentPatients).toBeGreaterThanOrEqual(1);
    expect(focus.inactive.patients.map(x => x.displayName)).not.toContain('Janela');
  });
  it('isolamento entre psicólogas mantido', async () => {
    const a = await person('PSYCHOLOGIST'), b = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Isolada');
    await link(a, patient);
    await put(patient, { timeZone: MAO, source: 'MANUAL' });
    await insertRaw(patient.id, new Date(Date.now() - 60000), MAO);
    expect((await list(a)).patients.map(x => x.displayName)).toContain('Isolada');
    expect((await list(b)).patients).toHaveLength(0);
    expect((await care.homeFocus.overview(b.identity, 'ADVANCED', true)).coverage.totalPatients).toBe(0);
    const unlinked = await withIdentity(db.runtime, b.identity, c => c.query('SELECT care_api.patient_time_zone($1) AS tz', [patient.id]));
    expect(unlinked.rows[0].tz).toBeNull();
  });
});

describe.sequential('migration 0066: sem backfill, rollback e reaplicação', () => {
  it('não reescreve linhas existentes; rollback descarta fusos e reaplicação passa nas invariantes', async () => {
    const p = await person('PATIENT');
    await put(p, { timeZone: MAO, source: 'MANUAL' });
    await record(p, { occurredAt: '2026-11-10T03:30:00Z' });
    const removed = await rollbackThroughMigration(db.migrator, '0066_user_time_zone_record_local_date.up.sql');
    // A 0066 é a primeira revertida; migrations posteriores (0068, 0069...) também saem
    // e são reaplicadas juntas abaixo. Todas devem ser estritamente posteriores à 0066.
    expect(removed[0]).toBe('0066_user_time_zone_record_local_date.up.sql');
    expect(removed.slice(1).every(name => name > removed[0]!)).toBe(true);
    expect([...removed].sort()).toEqual(removed);
    try {
      await assertDatabaseSecurityInvariants(db.runtime);
      expect((await db.admin.query("SELECT 1 FROM information_schema.columns WHERE table_schema='app' AND table_name IN ('users','emotional_records') AND column_name IN ('time_zone','time_zone_source','local_date')")).rowCount).toBe(0);
      // Linhas "antigas" (esquema anterior à 0066).
      const ids: string[] = [];
      for (const when of ['2026-11-10T02:30:00Z', '2026-11-10T03:30:00Z', '2026-10-01T12:00:00Z']) ids.push(await insertRaw(p.id, when, null));
      const snapshot = async () => (await db.admin.query('SELECT id,occurred_at,updated_at,version,md5(emotional_records::text) AS h FROM app.emotional_records ORDER BY id')).rows;
      const before = await snapshot();
      const usersBefore = (await db.admin.query('SELECT id,updated_at FROM app.users ORDER BY id')).rows;
      await migrate(db.migrator, migrationDirectory, 'up', removed);
      const after = (await db.admin.query('SELECT id,occurred_at,updated_at,version,time_zone,local_date FROM app.emotional_records ORDER BY id')).rows;
      expect(after).toHaveLength(before.length);
      expect(after.map(r => [r.id, r.occurred_at, r.updated_at, r.version])).toEqual(before.map(r => [r.id, r.occurred_at, r.updated_at, r.version]));
      expect(after.every(r => r.time_zone === null && r.local_date === null)).toBe(true);
      expect((await db.admin.query('SELECT id,updated_at FROM app.users ORDER BY id')).rows).toEqual(usersBefore);
      expect((await db.admin.query('SELECT count(*)::int AS n FROM app.users WHERE time_zone IS NOT NULL OR time_zone_source IS NOT NULL')).rows[0].n).toBe(0);
      expect(ids).toHaveLength(3);
    } finally {
      const names = (await db.migrator.query('SELECT name FROM migrations.applied')).rows.map(r => r.name);
      if (!names.includes(removed[0]!)) await migrate(db.migrator, migrationDirectory, 'up', removed);
    }
    await assertDatabaseSecurity(db.runtime);
    await assertDatabaseSecurityInvariants(db.runtime);
    // Depois da reaplicação tudo volta a funcionar.
    const q = await person('PATIENT');
    expect((await put(q, { timeZone: LIS, source: 'MANUAL' })).statusCode).toBe(200);
  });
});
