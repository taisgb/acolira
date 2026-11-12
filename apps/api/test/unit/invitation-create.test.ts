import { describe, expect, it } from 'vitest';
import { invitationCreate } from '../../src/modules/care/contracts.js';

describe('Invitation recipient contract', () => {
  it('keeps existing email-only clients compatible', () => {
    expect(invitationCreate.parse({ email: '  LEGACY@example.test ' })).toEqual({ email: 'legacy@example.test' });
  });
  it('normalizes the email and trims real recipient names', () => {
    expect(invitationCreate.parse({ email: '  ANA@example.test ', firstName: ' Ana Clara ', lastName: " D’Ávila Souza " }))
      .toEqual({ email: 'ana@example.test', firstName: 'Ana Clara', lastName: 'D’Ávila Souza' });
  });
  it.each([
    { firstName: 'Ana' }, { lastName: 'Silva' }, { firstName: '', lastName: 'Silva' },
    { firstName: 'Ana\nClara', lastName: 'Silva' }, { firstName: 'A'.repeat(50), lastName: 'B'.repeat(50) },
    { firstName: 'Ana', lastName: 'Silva', psychologistId: 'another-account' }, { token: 'must-not-be-supplied' },
  ])('rejects incomplete, invalid or identity-overriding input %#', input => {
    expect(invitationCreate.safeParse({ email: 'ana@example.test', ...input }).success).toBe(false);
  });
});
