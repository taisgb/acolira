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
import { AnalyticsRepository } from '../../src/modules/analytics/repository.js';
import { AnalyticsService } from '../../src/modules/analytics/service.js';
import { ReportService } from '../../src/modules/reports/service.js';
import { GoalService } from '../../src/modules/goals/service.js';
import { calendarDay, startOfCalendarDayMs } from '../../src/modules/care/home-focus-rules.js';
import type { Identity } from '../../src/security/authentication.js';
import { createTestDatabase } from './helpers/database.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' });
const crypto = new CryptoService(new LocalKeyProvider(new Map([['test', randomBytes(32)]]), 'test'));
const SP = 'America/Sao_Paulo', PAGO = 'Pacific/Pago_Pago', TYO = 'Asia/Tokyo';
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
const dailyOf = (body: { daily: { date: string; recordCount: number }[] }) => Object.fromEntries(body.daily.filter(d => d.recordCount > 0).map(d => [d.date, d.recordCount]));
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

const analyticsDays = (psych: Person, patientId: string, kind: 'summary' | 'advanced' | 'overview', qs: string) =>
  app.inject({ url: `/api/v1/psychologist/patients/${patientId}/analytics/${kind}?${qs}`, headers: hdr(psych) });

// Instantes reais em que o dia do paciente difere do dia da psicóloga (America/Sao_Paulo).
const CASES: { zone: string; now: string }[] = [
  { zone: TYO, now: '2026-09-10T20:00:00Z' },  // Tóquio 11/09 05h; São Paulo 10/09 17h (paciente à frente)
  { zone: PAGO, now: '2026-09-10T05:00:00Z' },  // Pago Pago 09/09 18h; São Paulo 10/09 02h (paciente atrás)
];

describe.sequential('P1: days no calendário do paciente (serviço, relógio simulado)', () => {
  it.each(CASES)('days=7 em $zone: hoje/ontem/-6 dentro; -7 e -8 fora; janela de exatamente 7 dias locais', async ({ zone, now }) => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', zone);
    await link(psych, patient);
    const today = calendarDay(new Date(now), zone);
    expect(today).not.toBe(calendarDay(new Date(now), SP));
    for (const back of [0, 1, 6, 7, 8]) await insertRecord(patient, localInstant(addDays(today, -back), zone, back === 0 ? 0 : 12, 30), zone);
    const before = (await db.admin.query('SELECT md5(string_agg(emotional_records::text,\'\' ORDER BY id)) AS h,count(*)::int AS n FROM app.emotional_records WHERE patient_id=$1', [patient.id])).rows[0];
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    const analytics = new AnalyticsService(new AnalyticsRepository(db.runtime, config.ACTIVITY_TIME_ZONE), care.entitlements);
    for (const advanced of [false, true]) {
      const view = await analytics.get(psych.identity, patient.id, { days: 7 }, advanced);
      expect(view.window.from).toBe(`${addDays(today, -6)}T00:00:00.000Z`);
      expect(view.window.to).toBe(`${addDays(today, 1)}T00:00:00.000Z`);
      expect(view.window.days).toBe(7);
      expect(view.window.timezone).toBe('PATIENT_LOCAL');
      expect(dailyOf(view)).toEqual({ [today]: 1, [addDays(today, -1)]: 1, [addDays(today, -6)]: 1 });
      expect(view.daily).toHaveLength(7);
      expect(JSON.stringify(view)).not.toContain(zone);
      if (advanced && 'previous' in view) expect(view.previous.window.days).toBe(7);
    }
    // from/to explícitos equivalentes devolvem o mesmo
    const explicit = await analytics.get(psych.identity, patient.id, { from: addDays(today, -6), to: addDays(today, 1) }, false);
    expect(dailyOf(explicit)).toEqual({ [today]: 1, [addDays(today, -1)]: 1, [addDays(today, -6)]: 1 });
    vi.useRealTimers();
    expect((await db.admin.query('SELECT md5(string_agg(emotional_records::text,\'\' ORDER BY id)) AS h,count(*)::int AS n FROM app.emotional_records WHERE patient_id=$1', [patient.id])).rows[0]).toEqual(before);
  });
  it.each(CASES)('PDF com days=7 em $zone usa a mesma janela de from/to equivalentes', async ({ zone, now }) => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', zone);
    await link(psych, patient);
    const today = calendarDay(new Date(now), zone);
    await insertRecord(patient, localInstant(today, zone, 0, 30), zone);
    await insertRecord(patient, localInstant(addDays(today, -7), zone, 12, 0), zone);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    const byDays = pdfText(await reportService.export(psych.identity, patient.id, { days: 7 }));
    const byRange = pdfText(await reportService.export(psych.identity, patient.id, { from: addDays(today, -6), to: addDays(today, 1) }));
    expect(byDays).toBe(byRange);
    expect(byDays).not.toContain(zone);
    const [y, m, d] = addDays(today, -6).split('-');
    expect(byDays).toContain(`${d}/${m}/${y}`);
  });
});

describe.sequential('P1: days via HTTP (relógio real)', () => {
  it.each([TYO, PAGO])('days=7 inclui hoje e ontem locais de %s, exclui 8 dias atrás; nenhuma resposta traz o nome do fuso', async zone => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', zone);
    await link(psych, patient);
    const today = calendarDay(Date.now(), zone);
    await insertRecord(patient, localInstant(today, zone, 0, 1), zone);
    await insertRecord(patient, localInstant(addDays(today, -1), zone, 12, 0), zone);
    await insertRecord(patient, localInstant(addDays(today, -8), zone, 12, 0), zone);
    for (const kind of ['summary', 'advanced', 'overview'] as const) {
      const r = await analyticsDays(psych, patient.id, kind, 'days=7');
      expect(r.statusCode, r.body).toBe(200);
      const body = r.json();
      expect(body.window.from.slice(0, 10)).toBe(addDays(today, -6));
      expect(body.window.to.slice(0, 10)).toBe(addDays(today, 1));
      expect(body.window.days).toBe(7);
      expect(body.summary.recordCount).toBe(Date.now() >= localInstant(today, zone, 0, 1).getTime() ? 2 : 1);
      expect(r.body).not.toContain(zone);
    }
    const pdf = await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/reports.pdf?days=7`, headers: hdr(psych) });
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });
  it('aceita os períodos dos clientes (7,14,30,90,365,366); rejeita 0, 367, não inteiro, e days com from/to', async () => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', TYO);
    await link(psych, patient);
    for (const days of [7, 14, 30, 90, 365, 366]) expect((await analyticsDays(psych, patient.id, 'summary', `days=${days}`)).statusCode, `days=${days}`).toBe(200);
    for (const qs of ['days=0', 'days=367', 'days=1.5', 'days=abc', 'days=', 'days=-7', 'days=7&from=2026-09-01', 'days=7&to=2026-09-08', 'days=7&from=2026-09-01&to=2026-09-08', 'from=2026-09-01', 'to=2026-09-08', '', 'days=7&extra=1']) {
      for (const kind of ['summary', 'advanced', 'overview'] as const) expect((await analyticsDays(psych, patient.id, kind, qs)).statusCode, `${kind}?${qs}`).toBe(400);
      // PDF tem rate limit de 10/min: só alguns casos representativos.
      if (['days=0', 'days=7&from=2026-09-01', 'from=2026-09-01', 'days=367'].includes(qs)) expect((await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/reports.pdf?${qs}`, headers: hdr(psych) })).statusCode, `pdf?${qs}`).toBe(400);
    }
    const service = new AnalyticsService(new AnalyticsRepository(db.runtime, config.ACTIVITY_TIME_ZONE), care.entitlements);
    await expect(service.get(psych.identity, patient.id, { days: 7, from: '2026-09-01' }, false)).rejects.toThrow();
    await expect(service.get(psych.identity, patient.id, { days: 367 }, false)).rejects.toThrow();
    await expect(reportService.export(psych.identity, patient.id, { days: 7, to: '2026-09-08' })).rejects.toThrow();
  });
  it('apps antigos: from/to explícitos continuam funcionando', async () => {
    const psych = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', TYO);
    await link(psych, patient);
    const utcToday = new Date().toISOString().slice(0, 10);
    const r = await analyticsDays(psych, patient.id, 'summary', `from=${addDays(utcToday, -6)}&to=${addDays(utcToday, 1)}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().window.days).toBe(7);
  });
  it('isolamento: psicóloga B não obtém janela nem análises do paciente de A (days)', async () => {
    const a = await person('PSYCHOLOGIST', SP), b = await person('PSYCHOLOGIST', SP), patient = await person('PATIENT', TYO);
    await link(a, patient);
    await insertRecord(patient, new Date(Date.now() - 3600_000), TYO);
    for (const kind of ['summary', 'advanced', 'overview'] as const) {
      const r = await analyticsDays(b, patient.id, kind, 'days=7');
      expect([403, 404], `${kind} ${r.body}`).toContain(r.statusCode);
      expect(r.body).not.toContain('window');
      expect(r.body).not.toContain(TYO);
    }
    const pdf = await app.inject({ url: `/api/v1/psychologist/patients/${patient.id}/reports.pdf?days=7`, headers: hdr(b) });
    expect([403, 404]).toContain(pdf.statusCode);
  });
});
