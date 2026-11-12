import { afterEach, expect, it, vi } from 'vitest';
import { v7 } from 'uuid';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { AppError } from '../../src/shared/errors.js';
import type { AuthService } from '../../src/modules/auth/service.js';
import type { CareServices } from '../../src/modules/care/services.js';
import type { CareRepository } from '../../src/modules/care/repository.js';
import type { CareMailService } from '../../src/modules/care/mail.js';
import type { EntitlementService } from '../../src/modules/entitlements/service.js';
import { InvitationService } from '../../src/modules/invitations/service.js';

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map(app => app.close())); });
async function fixture(outcome: { code?: string; id?: string } = { id: v7() }) {
  const createInvitation = vi.fn(async () => outcome);
  const encrypt = vi.fn(async () => ({}));
  const requireAccess = vi.fn(async () => {});
  const repository = {
    user: vi.fn(async () => ({ email_verified_at: new Date(), display_name: 'Synthetic Professional', email: 'professional@example.test' })),
    invitationProfessionalSpace: vi.fn(async () => null), createInvitation,
  } as unknown as CareRepository;
  const service = new InvitationService(repository, { encrypt } as unknown as CareMailService, { requireAccess } as unknown as EntitlementService);
  const userId = v7();
  const auth = { authenticate: async () => ({ identity: { userId, role: 'PSYCHOLOGIST' }, sessionId: v7() }) } as unknown as AuthService;
  const app = await buildApp(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: 'postgresql://localhost/offline' }),
    { checkDatabase: async () => {}, auth, care: { invitations: service } as unknown as CareServices });
  apps.push(app);
  const post = (payload: object) => app.inject({ method: 'POST', url: '/api/v1/invitations', headers: { authorization: 'Bearer synthetic' }, payload });
  return { post, createInvitation, encrypt, requireAccess };
}
const valid = { email: 'synthetic@example.test', firstName: 'Paula', lastName: 'Fernandes' };

it.each([
  ['PATIENT_LIMIT_REACHED', 403], ['INVITATION_ALREADY_PENDING', 409], ['RELATIONSHIP_ALREADY_ACTIVE', 409],
  ['EMAIL_NOT_VERIFIED', 403], ['SUBSCRIPTION_INACTIVE', 403], ['ACCESS_DENIED', 403],
] as const)('preserves the real invitation domain failure %s instead of replacing it with validation', async (code, status) => {
  const { post, createInvitation } = await fixture({ code });
  const response = await post(valid);
  expect(response.statusCode, response.body).toBe(status);
  expect(response.json()).toMatchObject({ code, requestId: expect.any(String) });
  expect(createInvitation).toHaveBeenCalledOnce();
  expect(response.body).not.toMatch(/Paula|Fernandes|synthetic@example|token|hash/);
});

it.each([
  [{ ...valid, email: 'invalid' }, 'INVITATION_INVALID_EMAIL'],
  [{ ...valid, firstName: '' }, 'INVITATION_FIRST_NAME_REQUIRED'],
  [{ email: valid.email, lastName: 'Fernandes' }, 'INVITATION_FIRST_NAME_REQUIRED'],
  [{ ...valid, lastName: '' }, 'INVITATION_LAST_NAME_REQUIRED'],
  [{ email: valid.email, firstName: 'Paula' }, 'INVITATION_LAST_NAME_REQUIRED'],
  [{ ...valid, firstName: 'Paula\nMaria' }, 'INVITATION_INVALID_FIRST_NAME'],
  [{ ...valid, lastName: 'Fer\nnandes' }, 'INVITATION_INVALID_LAST_NAME'],
  [{ ...valid, firstName: 'A'.repeat(50), lastName: 'B'.repeat(50) }, 'INVITATION_NAME_TOO_LONG'],
  [{ ...valid, psychologistId: 'forged' }, 'INVITATION_INVALID_REQUEST'],
] as const)('identifies invalid invitation input without exposing its contents %#', async (payload, code) => {
  const { post, createInvitation, encrypt } = await fixture();
  const response = await post(payload);
  expect(response.statusCode, response.body).toBe(400);
  expect(response.json().code).toBe(code);
  expect(createInvitation).not.toHaveBeenCalled(); expect(encrypt).not.toHaveBeenCalled();
  expect(response.body).not.toMatch(/Paula|Fernandes|synthetic@example|forged/);
});

it('preserves subscription failure before creating or queueing an invitation', async () => {
  const { post, requireAccess, createInvitation, encrypt } = await fixture();
  requireAccess.mockRejectedValueOnce(new AppError('SUBSCRIPTION_INACTIVE', 403));
  const response = await post(valid);
  expect(response.statusCode).toBe(403); expect(response.json().code).toBe('SUBSCRIPTION_INACTIVE');
  expect(createInvitation).not.toHaveBeenCalled(); expect(encrypt).not.toHaveBeenCalled();
});
it('does not disclose raw database errors to the mobile client', async () => {
  const { post, createInvitation } = await fixture();
  createInvitation.mockRejectedValueOnce(new Error('SELECT PRIVATE-RECIPIENT FROM private_table'));
  const response = await post(valid);
  expect(response.statusCode).toBe(500); expect(response.json().code).toBe('INTERNAL_ERROR');
  expect(response.body).not.toMatch(/SELECT|PRIVATE-RECIPIENT|private_table/);
});
it('continues to accept the legacy email-only invitation request', async () => {
  const { post, createInvitation } = await fixture();
  expect((await post({ email: valid.email })).statusCode).toBe(201);
  expect(createInvitation.mock.calls[0]).toBeDefined();
});
