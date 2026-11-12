import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { createCareServices, type CareServices } from '../../src/modules/care/services.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import type { Identity } from '../../src/security/authentication.js';
import { createTestDatabase } from './helpers/database.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' });
const crypto = new CryptoService(new LocalKeyProvider(new Map([['test', randomBytes(32)]]), 'test'));
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let auth: AuthService, care: CareServices, app: Awaited<ReturnType<typeof buildApp>>;
type Person = { id: string; identity: Identity; token: string };
beforeAll(async () => {
  db = await createTestDatabase();
  auth = await AuthService.create(db.runtime, loadAuthConfig({ JWT_SECRET_BASE64: randomBytes(32).toString('base64') }));
  care = createCareServices(db.runtime, config, crypto, { async send() {} });
  app = await buildApp(config, { auth, care, checkDatabase: async () => {} });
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
    VALUES($1,$2,$3,'ACTIVE',now(),now())`, [id, psych.id, patient.id]);
  return id;
}
async function details(patient: Person, first: string | null, last: string | null) {
  await withIdentity(db.runtime, patient.identity, c => c.query(
    'SELECT care_api.update_own_patient_details($1,$2,$3,$4)', [first, last, 'OTHER', 'PRIVATE-PRONOUNS']));
}
const overview = (psych: Person, query = '') => app.inject({
  url: `/api/v1/psychologist/patients/overview${query}`, headers: { authorization: `Bearer ${psych.token}` },
});
const readName = (actor: Identity, patientId: string) => withIdentity(db.runtime, actor, async c =>
  (await c.query<{ name: string | null }>('SELECT care_api.linked_patient_full_name($1) AS name', [patientId])).rows[0]!.name);

it('returns the registered full name without changing the nickname or exposing private details', async () => {
  const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Bia');
  await link(psych, patient); await details(patient, 'Beatriz', 'Oliveira Santos');
  const response = await overview(psych);
  expect(response.statusCode, response.body).toBe(200);
  expect(response.json().patients).toEqual([expect.objectContaining({ id: patient.id, displayName: 'Bia', fullName: 'Beatriz Oliveira Santos' })]);
  expect(response.body).not.toMatch(/PRIVATE-PRONOUNS|pronouns|firstName|lastName|@example/);
  await expect(withIdentity(db.runtime, psych.identity, c => c.query('SELECT * FROM care_private.patient_personal_details')))
    .rejects.toMatchObject({ code: '42501' });
});

it('searches surnames and nicknames and sorts and paginates by the shown full name', async () => {
  const psych = await person('PSYCHOLOGIST'), z = await person('PATIENT', 'AAA'), a = await person('PATIENT', 'ZZZ');
  await link(psych, z); await link(psych, a);
  await details(z, 'Zelda', 'Menezes'); await details(a, 'Ana', 'Costa');
  expect((await overview(psych, '?search=Menezes')).json().patients.map((p: { id: string }) => p.id)).toEqual([z.id]);
  expect((await overview(psych, '?search=AAA')).json().patients.map((p: { id: string }) => p.id)).toEqual([z.id]);
  const first = (await overview(psych, '?sort=NAME&limit=1')).json();
  expect(first.total).toBe(2); expect(first.patients[0].id).toBe(a.id);
  expect((await overview(psych, '?sort=NAME&limit=1&offset=1')).json().patients[0].id).toBe(z.id);
});

it('keeps missing registration names null so the client can retain its real nickname fallback', async () => {
  const psych = await person('PSYCHOLOGIST'), patient = await person('PATIENT', 'Nome disponível');
  await link(psych, patient);
  expect((await overview(psych)).json().patients[0]).toMatchObject({ displayName: 'Nome disponível', fullName: null });
  await details(patient, 'Maria', null);
  expect((await overview(psych)).json().patients[0].fullName).toBe('Maria');
});

it('denies cross-account, absent-context, forged-role, revoked-link and inactive-patient access', async () => {
  const psych = await person('PSYCHOLOGIST'), other = await person('PSYCHOLOGIST'), patient = await person('PATIENT');
  const relationship = await link(psych, patient); await details(patient, 'Nome', 'Protegido');
  expect(await readName(psych.identity, patient.id)).toBe('Nome Protegido');
  for (const actor of [other.identity, patient.identity, { userId: patient.id, role: 'ADMIN' as const }, { userId: patient.id, role: 'PSYCHOLOGIST' as const }]) {
    expect(await readName(actor, patient.id)).toBeNull();
  }
  expect((await db.runtime.query('SELECT care_api.linked_patient_full_name($1) AS name', [patient.id])).rows[0].name).toBeNull();
  expect((await overview(other, '?search=Protegido')).json().patients).toEqual([]);
  await db.admin.query("UPDATE app.users SET status='BLOCKED' WHERE id=$1", [patient.id]);
  expect(await readName(psych.identity, patient.id)).toBeNull();
  await db.admin.query("UPDATE app.users SET status='ACTIVE' WHERE id=$1", [patient.id]);
  await db.admin.query("UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=now() WHERE id=$1", [relationship]);
  expect(await readName(psych.identity, patient.id)).toBeNull();
  expect((await overview(psych)).json().patients).toEqual([]);
});
