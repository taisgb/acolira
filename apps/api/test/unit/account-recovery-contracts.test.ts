import {describe,expect,it} from 'vitest';
import {randomBytes} from 'node:crypto';
import {accountRecoveryConfirm,accountRecoveryRequest} from '../../src/modules/account-recovery/service.js';
import {renderEmail} from '../../src/infrastructure/email/templates.js';

const token=randomBytes(32).toString('base64url');
describe('account recovery contracts',()=>{
 it('normalises the e-mail and rejects extra fields',()=>{
  expect(accountRecoveryRequest.parse({email:'  Pessoa@Example.COM '})).toEqual({email:'pessoa@example.com'});
  expect(()=>accountRecoveryRequest.parse({email:'a@example.com',role:'ADMIN'})).toThrow();
 });
 it('accepts exactly one of currentPassword or newPassword',()=>{
  expect(accountRecoveryConfirm.safeParse({token,currentPassword:'x'}).success).toBe(true);
  expect(accountRecoveryConfirm.safeParse({token,newPassword:'a-valid-new-password'}).success).toBe(true);
  expect(accountRecoveryConfirm.safeParse({token,currentPassword:'x',newPassword:'a-valid-new-password'}).success).toBe(false);
  expect(accountRecoveryConfirm.safeParse({token}).success).toBe(false);
  expect(accountRecoveryConfirm.safeParse({token,currentPassword:'x',extra:1}).success).toBe(false);
 });
 it('applies the signup password policy to the new password and validates the token shape',()=>{
  expect(accountRecoveryConfirm.safeParse({token,newPassword:'curta'}).success).toBe(false);
  expect(accountRecoveryConfirm.safeParse({token,newPassword:'x'.repeat(129)}).success).toBe(false);
  expect(accountRecoveryConfirm.safeParse({token:'short',currentPassword:'x'}).success).toBe(false);
 });
 it('puts the recovery token only in the fragment of the web link',()=>{
  const mail=renderEmail({to:'a@example.com',kind:'account-recovery',token},'https://app.example.test');
  expect(mail.text).toContain(`https://app.example.test/recuperar-conta#token=${token}`);
  expect(mail.text).not.toMatch(/[?&]token=/);
  expect(renderEmail({to:'a@example.com',kind:'account-restored-password-reset',token:''},'https://app.example.test').text).toContain('senha foi redefinida');
  expect(renderEmail({to:'a@example.com',kind:'account-restored',token:''},'https://app.example.test').text).not.toContain('redefinida');
 });
});
