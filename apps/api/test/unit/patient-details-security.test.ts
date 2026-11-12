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
it('patient email change is no longer role-blocked: wrong password is refused by reauthentication before any challenge is created', async () => {
  const {service,auth,pool}=fixture();
  vi.mocked(auth.reauthenticate).mockRejectedValue(Object.assign(new Error('INVALID_CREDENTIALS'),{code:'INVALID_CREDENTIALS',statusCode:401}));
  await expect(service.requestEmail(patient,'wrong-password','other@example.org')).rejects.toMatchObject({code:'INVALID_CREDENTIALS',statusCode:401});
  expect(auth.reauthenticate).toHaveBeenCalledWith(patient,'wrong-password');
  expect(pool.connect).not.toHaveBeenCalled();
});
it('patient email-change confirmation with an invalid token is refused (400) and the database function is the only authority', async () => {
  const query=vi.fn(async(sql:string)=>({rows:sql.includes('confirm_email_change')?[{ok:false}]:[]}));
  const release=vi.fn();
  const pool = { connect: vi.fn(async()=>({query,release})) } as unknown as pg.Pool;
  const auth = { reauthenticate: vi.fn(), me: vi.fn(async()=>({email:'current@example.org'})) } as unknown as AuthService;
  const crypto = { encrypt: vi.fn(async()=>({})) } as unknown as CryptoService;
  const service = new AccountService(pool,auth,crypto,{} as EmailDelivery);
  await expect(service.confirmEmail(patient,'invalid-token')).rejects.toMatchObject({code:'INVALID_EMAIL_CHANGE_TOKEN',statusCode:400});
  expect(auth.me).toHaveBeenCalledWith(patient);
  expect(query.mock.calls.some(([sql])=>String(sql).includes('auth_api.confirm_email_change'))).toBe(true);
  expect(query).toHaveBeenCalledWith('COMMIT');
});
