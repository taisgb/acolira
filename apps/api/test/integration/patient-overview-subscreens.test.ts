import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices, type CareServices } from '../../src/modules/care/services.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import type { Identity } from '../../src/security/authentication.js';
import { createTestDatabase } from './helpers/database.js';

// Visão geral do paciente (Tela 1) e filtro de período de "Preparar sessão" (Tela 2).
const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' });
const crypto = new CryptoService(new LocalKeyProvider(new Map([['test', randomBytes(32)]]), 'test'));
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let auth: AuthService, care: CareServices, sessionItems: SessionItemService, app: Awaited<ReturnType<typeof buildApp>>;
type Person = { id: string; identity: Identity; token: string };
beforeAll(async () => {
  db = await createTestDatabase();
  auth = await AuthService.create(db.runtime, loadAuthConfig({ JWT_SECRET_BASE64: randomBytes(32).toString('base64') }));
  care = createCareServices(db.runtime, config, crypto, { async send() {} });
  sessionItems = new SessionItemService(db.runtime, crypto, null);
  app = await buildApp(config, { auth, care, sessionItems, checkDatabase: async () => {} });
});
afterAll(async () => { await app?.close(); await db?.close(); });
async function person(role: 'PATIENT' | 'PSYCHOLOGIST', displayName = 'Apelido'): Promise<Person> {
  const email = `${v7()}@example.com`, password = randomBytes(24).toString('hex');
  await auth.register({ email, password, role, displayName });
  const pair = await auth.login(email, password);
  const verified = await auth.authenticate(`Bearer ${pair.accessToken}`);
  const identity = { ...verified.identity, sessionId: verified.sessionId };
  await db.admin.query('UPDATE app.users SET email_verified_at=now() WHERE id=$1', [identity.userId]);
  if (role === 'PSYCHOLOGIST') await care.entitlements.requireAccess(identity);
  return { id: identity.userId, identity, token: pair.accessToken };
}
async function link(psych: Person, patient: Person) {
  const id = v7();
  await db.admin.query(`INSERT INTO app.psychologist_patient_relationships
    (id,psychologist_id,patient_id,status,started_at,history_access_from)
    VALUES($1,$2,$3,'ACTIVE',now() - interval '1 minute',now() - interval '1 minute')`, [id, psych.id, patient.id]);
  return id;
}
const get = (actor: Person, url: string) => app.inject({ url, headers: { authorization: `Bearer ${actor.token}` } });

it('returns full name and the count of shared notes only to the linked psychologist', async () => {
  const psych = await person('PSYCHOLOGIST'), other = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Bia');
  await link(psych, patient);
  await sessionItems.text(patient.identity, 'ITEM-COMPARTILHADO-1');
  await sessionItems.text(patient.identity, 'ITEM-COMPARTILHADO-2');

  const own = await get(psych, `/api/v1/psychologist/patients/${patient.id}/overview`);
  expect(own.statusCode, own.body).toBe(200);
  expect(own.json()).toMatchObject({ id: patient.id, displayName: 'Bia', fullName: null, sharedNotesCount: 2 });
  // A visão geral nunca carrega o conteúdo das notas.
  expect(own.body).not.toContain('ITEM-COMPARTILHADO');

  const foreign = await get(other, `/api/v1/psychologist/patients/${patient.id}/overview`);
  expect(foreign.statusCode).toBe(404);
  expect(foreign.body).not.toMatch(/sharedNotesCount|ITEM-COMPARTILHADO/);
  expect((await get(other, `/api/v1/psychologist/patients/${patient.id}/session-items`)).statusCode).toBe(404);
});

it('filters shared items by period without widening the authorized history', async () => {
  const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT');
  await link(psych, patient);
  await sessionItems.text(patient.identity, 'Assunto para a sessão');
  const base = `/api/v1/psychologist/patients/${patient.id}/session-items`;
  const past = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  expect((await get(psych, `${base}?from=${encodeURIComponent(past)}`)).json()).toHaveLength(1);
  expect((await get(psych, `${base}?from=${encodeURIComponent(future)}`)).json()).toEqual([]);
  // Um limite anterior ao vínculo não amplia o histórico: RLS continua autoritativo.
  expect((await get(psych, `${base}?from=${encodeURIComponent('2000-01-01T00:00:00.000Z')}`)).json()).toHaveLength(1);
  expect((await get(psych, `${base}?from=not-a-date`)).statusCode).toBe(400);
});

it('revokes overview and shared-note access immediately after the relationship ends', async () => {
  const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT');
  const relationship = await link(psych, patient);
  await sessionItems.text(patient.identity, 'Antes do encerramento');
  expect((await get(psych, `/api/v1/psychologist/patients/${patient.id}/overview`)).statusCode).toBe(200);
  await care.repository.endRelationship(psych.identity, relationship);
  expect((await get(psych, `/api/v1/psychologist/patients/${patient.id}/overview`)).statusCode).toBe(404);
  expect((await get(psych, `/api/v1/psychologist/patients/${patient.id}/session-items`)).statusCode).toBe(404);
});
