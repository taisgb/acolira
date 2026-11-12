import { randomBytes } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { v7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices, type CareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { assertDatabaseSecurityInvariants } from '../../src/infrastructure/database/security.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { AnalyticsRepository } from '../../src/modules/analytics/repository.js';
import { AnalyticsService } from '../../src/modules/analytics/service.js';
import { ReportService } from '../../src/modules/reports/service.js';
import { GoalService } from '../../src/modules/goals/service.js';
import { calendarDay, startOfCalendarDayMs } from '../../src/modules/care/home-focus-rules.js';
import type { Identity } from '../../src/security/authentication.js';
import { createTestDatabase, migrationDirectory, rollbackThroughMigration } from './helpers/database.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' });
const crypto = new CryptoService(new LocalKeyProvider(new Map([['test', randomBytes(32)]]), 'test'));
const SP = 'America/Sao_Paulo', MAO = 'America/Manaus', NOR = 'America/Noronha', LIS = 'Europe/Lisbon', KIR = 'Pacific/Kiritimati', PAGO = 'Pacific/Pago_Pago', KOL = 'Asia/Kolkata';
const MIGRATION = '0070_goal_checkin_patient_local_date.up.sql';
let db: Awaited<ReturnType<typeof createTestDatabase>>, auth: AuthService, care: CareServices, app: Awaited<ReturnType<typeof buildApp>>, goals: GoalService, reportService: ReportService;
type Person = { id: string; identity: Identity; token: string };
let emotionId = '';
beforeAll(async () => {
  db = await createTestDatabase();
  auth = await AuthService.create(db.runtime, loadAuthConfig({ JWT_SECRET_BASE64: randomBytes(32).toString('base64') }));
  care = createCareServices(db.runtime, config, crypto, { async send() {} });
  goals = new GoalService(db.runtime, crypto, config.ACTIVITY_TIME_ZONE);
  const analytics = new AnalyticsService(new AnalyticsRepository(db.runtime, config.ACTIVITY_TIME_ZONE), care.entitlements);
  const reports = reportService = new ReportService(new AnalyticsRepository(db.runtime, config.ACTIVITY_TIME_ZONE), care.entitlements, goals);
  app = await buildApp(config, { auth, care, analytics, reports, goals, checkDatabase: async () => {} });
  emotionId = (await db.admin.query('SELECT id FROM app.emotions WHERE is_active LIMIT 1')).rows[0].id;
});
afterAll(async () => { await app?.close(); await db?.close(); });
afterEach(() => { vi.useRealTimers(); });

async function person(role: 'PATIENT' | 'PSYCHOLOGIST', zone: string | null = null): Promise<Person> {
  const email = `${v7()}@example.com`, password = randomBytes(24).toString('hex');
  await auth.register({ email, password, role, displayName: 'Pessoa' });
  const pair = await auth.login(email, password);
  const verified = await auth.authenticate(`Bearer ${pair.accessToken}`);
  const identity = { ...verified.identity, sessionId: verified.sessionId };
  await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1', [identity.userId]);
  if (role === 'PSYCHOLOGIST') {
    await db.admin.query("UPDATE app.subscriptions SET plan_id=(SELECT id FROM app.plans WHERE code='ADVANCED'),status='ACTIVE',amount=14990,billing_cycle='MONTHLY',current_period_start=now(),current_period_end=now()+interval '30 days' WHERE psychologist_id=$1", [identity.userId]);
  }
  const p = { id: identity.userId, identity, token: pair.accessToken };
  if (zone) await setZone(p, zone);
  return p;
}
const setZone = (p: Person, zone: string | null) => db.admin.query('UPDATE app.users SET time_zone=$2,time_zone_source=$3 WHERE id=$1', [p.id, zone, zone ? 'MANUAL' : null]);
const hdr = (p: Person) => ({ authorization: `Bearer ${p.token}` });
async function link(psych: Person, patient: Person) {
  await db.admin.query(`INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from)
    VALUES($1,$2,$3,'ACTIVE','2020-01-01T00:00:00Z','2020-01-01T00:00:00Z')`, [v7(), psych.id, patient.id]);
}
/** Insere como o app (com o fuso gravado no registro) ou como linha antiga (zone=null: sem time_zone/local_date). */
async function insertRecord(patient: Person, at: Date | string, zone: string | null, intensity = 3) {
  const id = v7();
  await db.admin.query(`INSERT INTO app.emotional_records(id,patient_id,emotion_id,intensity,occurred_at,context_tags,context_analysis_allowed${zone ? ',time_zone' : ''}) VALUES($1,$2,$3,$4,$5,ARRAY['WORK'],true${zone ? ',$6' : ''})`,
    zone ? [id, patient.id, emotionId, intensity, at, zone] : [id, patient.id, emotionId, intensity, at]);
  return id;
}
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Instante em que o relógio do fuso marca `hh:mm` no dia local `day`. */
const localInstant = (day: string, zone: string, hh: number, mm: number) => new Date(startOfCalendarDayMs(day, zone) + (hh * 60 + mm) * 60000);
const analyticsGet = (psych: Person, patientId: string, kind: 'summary' | 'advanced', from: string, to: string) =>
  app.inject({ url: `/api/v1/psychologist/patients/${patientId}/analytics/${kind}?from=${from}&to=${to}`, headers: hdr(psych) });
const dailyOf = (body: { daily: { date: string; recordCount: number }[] }) => Object.fromEntries(body.daily.filter(d => d.recordCount > 0).map(d => [d.date, d.recordCount]));
const snapshot = async () => ({
  records: (await db.admin.query('SELECT id,occurred_at,updated_at,time_zone,local_date,md5(emotional_records::text) AS h FROM app.emotional_records ORDER BY id')).rows,
  checkins: (await db.admin.query('SELECT id,checkin_date,created_at,md5(care_goal_observations::text) AS h FROM app.care_goal_observations ORDER BY id')).rows,
});

describe.sequential('R1: análises individuais no calendário do paciente', () => {
  it.each([SP, MAO, NOR, LIS, 'UTC'])('23h30 e 00h30 locais caem em dias locais distintos (%s), em from/to locais', async zone => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', zone);
    await link(psych, patient);
    await insertRecord(patient, localInstant('2026-09-10', zone, 23, 30), zone);
    await insertRecord(patient, localInstant('2026-09-11', zone, 0, 30), zone);
    const r = await analyticsGet(psych, patient.id, 'summary', '2026-09-09', '2026-09-13');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json();
    expect(dailyOf(body)).toEqual({ '2026-09-10': 1, '2026-09-11': 1 });
    expect(body.window.timezone).toBe('PATIENT_LOCAL');
    expect(body.window.from).toBe('2026-09-09T00:00:00.000Z');
  });
  it('mesmo instante: o dia depende do fuso do paciente (Manaus conta no dia local de Manaus)', async () => {
    const psych = await person('PSYCHOLOGIST');
    const instant = '2026-09-11T02:00:00Z'; // 23h de 10/09 em Manaus (UTC-4); 23h de 10/09 em Brasília; 02h de 11/09 em UTC
    const expected: Record<string, string> = { [MAO]: '2026-09-10', [SP]: '2026-09-10', 'UTC': '2026-09-11', [LIS]: '2026-09-11', [NOR]: '2026-09-11' };
    for (const [zone, day] of Object.entries(expected)) {
      const patient = await person('PATIENT', zone);
      await link(psych, patient);
      await insertRecord(patient, instant, zone);
      const body = (await analyticsGet(psych, patient.id, 'advanced', '2026-09-07', '2026-09-14')).json();
      expect(dailyOf(body), zone).toEqual({ [day]: 1 });
      const emotionTimeline = body.timeline[0].days.filter((d: { recordCount: number }) => d.recordCount > 0);
      expect(emotionTimeline.map((d: { date: string }) => d.date), zone).toEqual([day]);
    }
  });
  it('mapa de horários: 21h de Brasília aparece na hora 21 e no dia da semana local (não na hora 0)', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', SP);
    await link(psych, patient);
    // 2026-09-10 é quinta-feira (4). 21h em SP = 00h UTC de sexta.
    await insertRecord(patient, localInstant('2026-09-10', SP, 21, 0), SP);
    const body = (await analyticsGet(psych, patient.id, 'advanced', '2026-09-07', '2026-09-14')).json();
    const cells = body.patterns.heatmap.filter((c: { recordCount: number }) => c.recordCount > 0);
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ weekday: 4, hour: 21, recordCount: 1 });
    expect(body.patterns.timezone).toBe('PATIENT_LOCAL');
  });
  it('registros antigos (fuso/data nulos) usam o dia do fallback; trocar o fuso NÃO muda o dia dos já gravados', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', SP);
    await link(psych, patient);
    const oldRow = await insertRecord(patient, '2026-09-11T02:30:00Z', null); // 23h30 de 10/09 em SP (fallback)
    const newRow = await insertRecord(patient, '2026-09-11T02:30:00Z', SP);
    const read = async () => dailyOf((await analyticsGet(psych, patient.id, 'summary', '2026-09-09', '2026-09-13')).json());
    expect(await read()).toEqual({ '2026-09-10': 2 });
    const before = (await db.admin.query('SELECT id,updated_at,time_zone,local_date,md5(emotional_records::text) AS h FROM app.emotional_records WHERE patient_id=$1 ORDER BY id', [patient.id])).rows;
    expect(before.find(r => r.id === oldRow)).toMatchObject({ time_zone: null, local_date: null });
    await setZone(patient, 'Pacific/Auckland');
    expect(await read()).toEqual({ '2026-09-10': 2 });
    await setZone(patient, null);
    expect(await read()).toEqual({ '2026-09-10': 2 });
    const after = (await db.admin.query('SELECT id,updated_at,time_zone,local_date,md5(emotional_records::text) AS h FROM app.emotional_records WHERE patient_id=$1 ORDER BY id', [patient.id])).rows;
    expect(after).toEqual(before);
    expect(newRow).toBeTruthy();
  });
  it('apps antigos: from/to calculados em UTC continuam aceitos, inclusive com paciente a oeste de UTC', async () => {
    const psych = await person('PSYCHOLOGIST');
    for (const zone of [PAGO, KIR, MAO]) {
      const patient = await person('PATIENT', zone);
      await link(psych, patient);
      const utcToday = new Date().toISOString().slice(0, 10);
      const r = await analyticsGet(psych, patient.id, 'summary', addDays(utcToday, -6), addDays(utcToday, 1));
      expect(r.statusCode, `${zone} ${r.body}`).toBe(200);
      expect(r.json().window.timezone).toBe('PATIENT_LOCAL');
      // limites inválidos continuam rejeitados (depois de amanhã nos dois calendários)
      expect((await analyticsGet(psych, patient.id, 'summary', addDays(utcToday, -6), addDays(utcToday, 3))).statusCode).toBe(400);
    }
  });
});

describe.sequential('R2: dashboard da psicóloga no fuso dela', () => {
  const today = (zone: string) => calendarDay(Date.now(), zone);
  it('série de 30 dias completa, consecutiva (inclui virada de mês), com zeros e média nula; dia do registro no fuso da psicóloga, não do paciente', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', LIS);
    await link(psych, patient);
    const yesterdaySP = addDays(today(SP), -1);
    // 22h30 do dia de ontem em SP: em Lisboa já é o dia seguinte (hoje de SP).
    const at = localInstant(yesterdaySP, SP, 22, 30);
    await insertRecord(patient, at, LIS, 4);
    expect((await db.admin.query('SELECT local_date::text AS d FROM app.emotional_records WHERE patient_id=$1', [patient.id])).rows[0].d).toBe(calendarDay(at, LIS));
    const raw = await app.inject({ url: '/api/v1/psychologist/dashboard', headers: hdr(psych) });
    expect(raw.statusCode, raw.body).toBe(200);
    const body = raw.json();
    expect(body.timeZone).toBe(SP);
    expect(body.daily).toHaveLength(30);
    expect(body.daily[0].date).toBe(addDays(today(SP), -29));
    expect(body.daily[29].date).toBe(today(SP));
    body.daily.forEach((d: { date: string }, i: number) => expect(d.date).toBe(addDays(body.daily[0].date, i)));
    const withRecords = body.daily.filter((d: { recordCount: number }) => d.recordCount > 0);
    expect(withRecords).toEqual([{ date: yesterdaySP, recordCount: 1, meanIntensity: 4 }]);
    expect(body.daily.filter((d: { recordCount: number }) => d.recordCount === 0).every((d: { meanIntensity: number | null }) => d.meanIntensity === null)).toBe(true);
    expect(body.recordCount30Days).toBe(1);
    expect(raw.body).not.toContain(LIS);
    // Com fuso próprio armazenado, a série usa o dele.
    await setZone(psych, LIS);
    const lis = (await app.inject({ url: '/api/v1/psychologist/dashboard', headers: hdr(psych) })).json();
    expect(lis.timeZone).toBe(LIS);
    expect(lis.daily[29].date).toBe(today(LIS));
    expect(lis.daily.filter((d: { recordCount: number }) => d.recordCount > 0).map((d: { date: string }) => d.date)).toEqual([calendarDay(at, LIS)]);
  });
  it('sem registros: 30 dias de zeros; psicóloga B não vê pacientes/registros da A', async () => {
    const a = await person('PSYCHOLOGIST'), b = await person('PSYCHOLOGIST'), patient = await person('PATIENT', KOL);
    await link(a, patient);
    await insertRecord(patient, new Date(Date.now() - 3600_000), KOL);
    const empty = (await app.inject({ url: '/api/v1/psychologist/dashboard', headers: hdr(b) })).json();
    expect(empty.daily).toHaveLength(30);
    expect(empty.daily.every((d: { recordCount: number; meanIntensity: number | null }) => d.recordCount === 0 && d.meanIntensity === null)).toBe(true);
    expect(empty.patientCount).toBe(0);
    expect(empty.recent).toEqual([]);
  });
});

describe.sequential('isolamento e minimização do fuso do paciente', () => {
  it('nenhuma resposta à psicóloga contém o fuso IANA do paciente; B não acessa dados de pacientes de A', async () => {
    const a = await person('PSYCHOLOGIST', SP), b = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', KOL);
    await link(a, patient);
    await insertRecord(patient, new Date(Date.now() - 86400000), KOL);
    const to = addDays(new Date().toISOString().slice(0, 10), 1), from = addDays(to, -7);
    const outputs = [
      (await analyticsGet(a, patient.id, 'summary', from, to)).body,
      (await analyticsGet(a, patient.id, 'advanced', from, to)).body,
      (await app.inject({ url: '/api/v1/psychologist/dashboard', headers: hdr(a) })).body,
      (await app.inject({ url: '/api/v1/psychologist/patients/overview', headers: hdr(a) })).body,
      (await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/overview`, headers: hdr(a) })).body,
    ];
    for (const out of outputs) { expect(out.length).toBeGreaterThan(20); expect(out).not.toContain('Kolkata'); expect(out).not.toContain('Asia/'); }
    const pdf = await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/reports.pdf?from=${from}&to=${to}`, headers: hdr(a) });
    expect(pdf.statusCode, pdf.body).toBe(200);
    expect(pdfText(pdf.rawPayload)).not.toContain('Kolkata');
    expect(pdf.rawPayload.toString('latin1')).not.toContain('Kolkata');
    // Isolamento
    expect((await analyticsGet(b, patient.id, 'summary', from, to)).statusCode).toBe(404);
    expect((await analyticsGet(b, patient.id, 'advanced', from, to)).statusCode).toBe(404);
    expect((await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/reports.pdf?from=${from}&to=${to}`, headers: hdr(b) })).statusCode).toBe(404);
    const dash = (await app.inject({ url: '/api/v1/psychologist/dashboard', headers: hdr(b) })).json();
    expect(dash.recordCount30Days).toBe(0);
    // O fuso do paciente não é legível pela psicóloga (RLS) nem por função de outro paciente.
    expect((await withIdentity(db.runtime, b.identity, c => c.query('SELECT care_api.patient_time_zone($1) AS z', [patient.id]))).rows[0].z).toBeNull();
    const other = await person('PATIENT', MAO);
    expect((await withIdentity(db.runtime, other.identity, c => c.query('SELECT care_api.own_time_zone() AS z'))).rows[0].z).toBe(MAO);
    await expect(withIdentity(db.runtime, other.identity, c => c.query("UPDATE app.users SET time_zone='UTC',time_zone_source='MANUAL' WHERE id=$1", [patient.id]))).rejects.toMatchObject({ code: '42501' });
    expect((await db.admin.query('SELECT time_zone FROM app.users WHERE id=$1', [patient.id])).rows[0].time_zone).toBe(KOL);
  });
});

/** Extrai o texto dos fluxos Flate do PDF: cada operador TJ (hex com ajustes de kerning) vira uma linha. */
function pdfText(buf: Buffer): string {
  const raw = buf.toString('latin1'), lines: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    let content: string;
    try { content = inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1'); } catch { continue; }
    for (const tj of content.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      lines.push([...tj[1]!.matchAll(/<([0-9a-fA-F]*)>/g)].map(h => Buffer.from(h[1]!, 'hex').toString('latin1')).join(''));
    }
  }
  return lines.join('\n');
}

describe.sequential('C4: PDF', () => {
  it('data de emissão no fuso da psicóloga; período no calendário do paciente; sem nome de fuso', async () => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', LIS);
    await link(psych, patient);
    await insertRecord(patient, '2026-02-10T12:00:00Z', LIS);
    // 02h30 UTC de 01/03: em SP ainda é 28/02 (23h30); em Lisboa já é 01/03.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T02:30:00Z') });
    // Chamada direta ao serviço: o relógio simulado inviabilizaria a validação do JWT.
    const q = { from: '2026-02-01', to: '2026-03-01' };
    const pdf = await reportService.export(psych.identity, patient.id, q);
    const text = pdfText(pdf);
    expect(text).toContain('Emitido em: 28/02/2026');
    expect(text).not.toContain('Emitido em: 01/03/2026');
    expect(text).toContain('calendário local do paciente');
    expect(text).not.toContain('UTC');
    expect(text).not.toContain('Lisbon');
    await setZone(psych, 'Pacific/Auckland');
    expect(pdfText(await reportService.export(psych.identity, patient.id, q))).toContain('Emitido em: 01/03/2026');
  });
});

describe.sequential('C3: check-in de metas com data do servidor', () => {
  async function activeGoal(zone: string | null) {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', zone);
    await link(psych, patient);
    const { id } = await goals.create(psych.identity, patient.id, { title: 'Caminhar', measurement: 'Dias caminhando', unit: '', baseline: null, target: null, trackingType: 'FREQUENCY', frequencyTarget: 3 });
    const goal = (await goals.list(patient.identity)).find(g => g.id === id)!;
    await goals.status(patient.identity, id, { expectedVersion: goal.version, status: 'ACTIVE' });
    return { psych, patient, id };
  }
  const post = (p: Person, id: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/care-goals/${id}/check-ins`, headers: hdr(p), payload });
  const rows = async (id: string) => (await db.admin.query('SELECT checkin_date::text AS d FROM app.care_goal_observations WHERE goal_id=$1 ORDER BY checkin_date', [id])).rows.map(r => r.d as string);
  const now = () => Date.now();

  it('fuso MANUAL armazenado prevalece: o timeZone do corpo é ignorado', async () => {
    const { patient, id } = await activeGoal(PAGO);
    const pagoToday = calendarDay(now(), PAGO);
    // Kiritimati está 1-2 dias à frente de Pago_Pago: se o corpo valesse, -7 dias de Pago_Pago seria > 7 dias atrás.
    const ok = await post(patient, id, { date: addDays(pagoToday, -7), timeZone: KIR, outcome: 'DONE' });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await post(patient, id, { date: addDays(pagoToday, -8), timeZone: KIR, outcome: 'DONE' })).statusCode).toBe(400);
    expect((await post(patient, id, { date: addDays(pagoToday, 1), timeZone: KIR, outcome: 'DONE' })).statusCode).toBe(400);
    expect(await rows(id)).toEqual([addDays(pagoToday, -7)]);
  });
  it('paciente em Kiritimati ou Pago_Pago registra o "hoje" local dentro da janela', async () => {
    for (const zone of [KIR, PAGO]) {
      const { patient, id } = await activeGoal(zone);
      const today = calendarDay(now(), zone);
      const r = await post(patient, id, { date: today, timeZone: SP, outcome: 'PARTIAL' });
      expect(r.statusCode, `${zone} ${r.body}`).toBe(201);
      expect(await rows(id)).toEqual([today]);
    }
  });
  it('sem fuso armazenado usa o do corpo (validado); sem os dois, o fallback; corpo sem timeZone é aceito', async () => {
    const a = await activeGoal(null);
    const kirToday = calendarDay(now(), KIR);
    expect((await post(a.patient, a.id, { date: addDays(kirToday, -7), timeZone: KIR, outcome: 'DONE' })).statusCode).toBe(201);
    expect((await post(a.patient, a.id, { date: addDays(kirToday, -8), timeZone: KIR, outcome: 'DONE' })).statusCode).toBe(400);
    expect((await post(a.patient, a.id, { date: kirToday, timeZone: 'Mars/Olympus', outcome: 'DONE' })).statusCode).toBe(400);
    const b = await activeGoal(null);
    const spToday = calendarDay(now(), SP);
    expect((await post(b.patient, b.id, { date: addDays(spToday, -7), outcome: 'NOT_DONE' })).statusCode).toBe(201);
    expect((await post(b.patient, b.id, { date: addDays(spToday, -8), outcome: 'NOT_DONE' })).statusCode).toBe(400);
    expect(await rows(b.id)).toEqual([addDays(spToday, -7)]);
  });
  it('duplicado na mesma data local: mesmo erro de hoje (409) e nenhuma segunda linha', async () => {
    const { patient, id } = await activeGoal(MAO);
    const date = calendarDay(now(), MAO);
    expect((await post(patient, id, { date, timeZone: MAO, outcome: 'DONE' })).statusCode).toBe(201);
    const dup = await post(patient, id, { date, outcome: 'NOT_DONE' });
    expect(dup.statusCode).toBe(409);
    expect(await rows(id)).toEqual([date]);
  });
  it('a função SQL valida -8/+1 dias na data local do paciente (fuso armazenado)', async () => {
    for (const zone of [KIR, PAGO]) {
      const { patient, id } = await activeGoal(zone);
      const today = calendarDay(now(), zone);
      const call = (date: string) => withIdentity(db.runtime, patient.identity, c => c.query('SELECT care_api.checkin_care_goal($1,$2,$3,$4,false) AS r', [v7(), id, date, '{}']));
      for (const delta of [-8, 1]) expect((await call(addDays(today, delta))).rows[0].r, `${zone} ${delta}`).toBe(true);
      for (const delta of [-9, 2]) await expect(call(addDays(today, delta)), `${zone} ${delta}`).rejects.toMatchObject({ code: '22023' });
    }
  });
});

describe.sequential('migration 0070: dados preservados, rollback e reaplicação', () => {
  it('snapshot de registros e check-ins idêntico antes/depois do rollback e da reaplicação; down restaura a janela UTC', async () => {
    const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', MAO);
    await link(psych, patient);
    await insertRecord(patient, '2026-09-11T02:00:00Z', MAO);
    await insertRecord(patient, '2026-09-11T02:00:00Z', null);
    const { id } = await goals.create(psych.identity, patient.id, { title: 'Caminhar', measurement: 'Dias caminhando', unit: '', baseline: null, target: null, trackingType: 'FREQUENCY', frequencyTarget: 3 });
    const goal = (await goals.list(patient.identity)).find(g => g.id === id)!;
    await goals.status(patient.identity, id, { expectedVersion: goal.version, status: 'ACTIVE' });
    await goals.checkin(patient.identity, id, { date: calendarDay(Date.now(), MAO), outcome: 'DONE' });
    const before = await snapshot();
    expect(before.records.length).toBeGreaterThan(1);
    expect(before.checkins.length).toBeGreaterThan(0);
    const def = async () => (await db.admin.query("SELECT pg_get_functiondef('care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean)'::regprocedure) AS d")).rows[0].d as string;
    expect(await def()).toContain('activity_fallback_time_zone');
    const removed = await rollbackThroughMigration(db.migrator, MIGRATION);
    expect(removed[0]).toBe(MIGRATION);
    expect(await snapshot()).toEqual(before);
    const old = await def();
    expect(old).toContain("AT TIME ZONE 'UTC'");
    expect(old).not.toContain('activity_fallback_time_zone');
    expect((await db.admin.query("SELECT to_regprocedure('care_api.own_time_zone()') AS a,to_regprocedure('app.activity_fallback_time_zone()') AS b")).rows[0]).toEqual({ a: null, b: null });
    await assertDatabaseSecurityInvariants(db.runtime);
    await migrate(db.migrator, migrationDirectory, 'up', removed);
    expect(await snapshot()).toEqual(before);
    expect(await def()).toContain('activity_fallback_time_zone');
    expect((await db.admin.query("SELECT has_function_privilege('acolira_app','care_api.own_time_zone()','EXECUTE') AS a,has_function_privilege('public','care_api.own_time_zone()','EXECUTE') AS p,has_function_privilege('acolira_app','care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean)','EXECUTE') AS c,(SELECT prosecdef FROM pg_proc WHERE oid='care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean)'::regprocedure) AS d")).rows[0]).toEqual({ a: true, p: false, c: true, d: true });
    await assertDatabaseSecurityInvariants(db.runtime);
  });
});
