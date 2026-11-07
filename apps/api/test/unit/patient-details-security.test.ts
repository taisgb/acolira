import { expect, it, vi } from 'vitest';
import type pg from 'pg';
import { AccountService } from '../../src/modules/account/service.js';
import type { AuthService } from '../../src/modules/auth/service.js';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import type { EmailDelivery } from '../../src/infrastructure/email/service.js';

const patient = { userId: '01996c00-0000-7000-8000-000000000001', role: 'PATIENT' as const };
const professional = { ...patient, role: 'PSYCHOLOGIST' as const };
const admin = { ...patient, role: 'ADMIN' as const };
function fixture() {
  const pool = { connect: vi.fn() } as unknown as pg.Pool;
  const auth = { reauthenticate: vi.fn(), me: vi.fn() } as unknown as AuthService;
  const service = new AccountService(pool,auth,{} as CryptoService,{} as EmailDelivery);
  return {pool,auth,service};
}
const blank = { firstName:null,lastName:null,pronouns:null,pronounsCustom:null };

it.each([professional,admin])('rejects non-patient personal-data reads before database access (%s)', async actor => {
  const {pool,service}=fixture();
  await expect(service.patientDetails(actor)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  expect(pool.connect).not.toHaveBeenCalled();
});
it.each([professional,admin])('rejects non-patient personal-data writes before database access (%s)', async actor => {
  const {pool,service}=fixture();
  await expect(service.updatePatientDetails(actor,blank)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  expect(pool.connect).not.toHaveBeenCalled();
});
it('blocks patient requests to change email before reauthentication', async () => {
  const {service,auth,pool}=fixture();
  await expect(service.requestEmail(patient,'placeholder','other@example.org')).rejects.toMatchObject({code:'EMAIL_CHANGE_NOT_ALLOWED',statusCode:403});
  expect(auth.reauthenticate).not.toHaveBeenCalled();
  expect(pool.connect).not.toHaveBeenCalled();
});
it('blocks patient email-change confirmation before loading account', async () => {
  const {service,auth,pool}=fixture();
  await expect(service.confirmEmail(patient,'placeholder')).rejects.toMatchObject({code:'EMAIL_CHANGE_NOT_ALLOWED',statusCode:403});
  expect(auth.me).not.toHaveBeenCalled();
  expect(pool.connect).not.toHaveBeenCalled();
});
