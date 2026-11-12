import { expect, it, vi } from 'vitest';
import type pg from 'pg';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import type { Identity } from '../../src/security/authentication.js';
import { PushDeviceService } from '../../src/modules/push-devices/service.js';

it.each(['PSYCHOLOGIST', 'ADMIN'])('blocks %s from patient push preferences before querying the database', async role => {
  const query = vi.fn();
  const service = new PushDeviceService(
    { query } as unknown as pg.Pool,
    {} as CryptoService,
  );
  const actor = { userId: '00000000-0000-7000-8000-000000000001', role } as Identity;
  await expect(service.patientPreferences(actor, 'session')).rejects.toMatchObject({
    code: 'ACCESS_DENIED', statusCode: 403,
  });
  await expect(service.updatePatientPreference(actor, 'session', 'GOAL', true))
    .rejects.toMatchObject({ code: 'ACCESS_DENIED', statusCode: 403 });
  expect(query).not.toHaveBeenCalled();
});

it('does not expose preferences when its database contract is not installed', async () => {
  const query = vi.fn(async () => ({ rows: [{ available: false }] }));
  const service = new PushDeviceService(
    { query } as unknown as pg.Pool,
    {} as CryptoService,
  );
  const actor = { userId: '00000000-0000-7000-8000-000000000001', role: 'PATIENT' } as Identity;
  await expect(service.patientPreferences(actor, 'session')).resolves.toEqual({
    available: false, preferences: [],
  });
  expect(query).toHaveBeenCalledOnce();
});
