import { randomBytes } from 'node:crypto';
import { beforeEach,describe,expect,it,vi } from 'vitest';
import { SmtpEmailDelivery } from '../../src/infrastructure/email/service.js';
import { loadCareConfig } from '../../src/modules/care/config.js';
const mocks=vi.hoisted(()=>({sendMail:vi.fn()}));
vi.mock('nodemailer',()=>({default:{createTransport:()=>({sendMail:mocks.sendMail})}}));
beforeEach(()=>{mocks.sendMail.mockReset().mockResolvedValue({accepted:['test@example.com'],rejected:[]});});
function delivery(){return new SmtpEmailDelivery(loadCareConfig({PUBLIC_APP_ORIGIN:'https://app.acolira.example',LOCAL_CRYPTO_KEYS_JSON:JSON.stringify({v1:randomBytes(32).toString('base64')})}));}
describe('recovery mail content',()=>{
 it('uses only configured origin and a URL fragment for the recovery token',async()=>{
  const token=randomBytes(32).toString('base64url');await delivery().send({kind:'reset-password',to:'test@example.com',token});
  const sent=mocks.sendMail.mock.calls[0]![0];expect(sent.text).toContain(`https://app.acolira.example/reset-password#token=${token}`);expect(sent.subject).not.toContain(token);expect(sent.text).not.toContain('?token=');
 });
 it('sends a password change notice without credentials or action URL',async()=>{
  await delivery().send({kind:'password-changed',to:'test@example.com',token:''});const sent=mocks.sendMail.mock.calls[0]![0];expect(sent.subject).toBe('Senha do Acolira alterada');expect(sent.text).toContain('sessões anteriores foram encerradas');expect(sent.text).not.toMatch(/https?:|token=|senha:/);
 });
});

it('uses the admin reset page with a fragment-only token',async()=>{
 const token=randomBytes(32).toString('base64url');await delivery().send({kind:'reset-password',to:'test@example.com',token,adminRecovery:true});
 const sent=mocks.sendMail.mock.calls[0]![0];expect(sent.text).toContain(`https://app.acolira.example/admin/reset-password#token=${token}`);expect(sent.text).not.toContain('?token=');
});
