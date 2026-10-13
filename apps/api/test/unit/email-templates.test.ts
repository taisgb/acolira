import {it,expect} from 'vitest';
import {renderEmail} from '../../src/infrastructure/email/templates.js';

it('renders patient invitation with escaped name, fragment CTA, expiry and plain text',()=>{
 const mail=renderEmail({kind:'invitation',to:'patient@example.test',token:'opaque',senderName:'João <Silva>',expiresAt:'2026-10-05T12:00:00Z'},'https://acolira.example','acolira.example');
 expect(mail.subject).toBe('João <Silva> convidou você para o Acolira');
 expect(mail.html).toContain('João &lt;Silva&gt;');
 expect(mail.html).not.toContain('João <Silva>');
 expect(mail.html).toContain('Crie sua conta ou entre para aceitar o convite.');
 expect(mail.html).toContain('/accept-invitation#token=opaque');
 expect(mail.text).toContain('05/10/2026');
 expect(mail.html).toContain('max-width:600px');
 expect(mail.html).not.toMatch(/<script|<link|Psicóloga|Psicólogo|Dra\./);
});

it('uses the active professional subdomain and identity for patient invitations',()=>{
 const mail=renderEmail({kind:'invitation',to:'patient@example.test',token:'opaque',senderName:'Taís Guimarães Bomfim',professionalSpace:{slug:'taisgb',spaceName:'Taís Psicologia',professionalName:'Taís Guimarães Bomfim',registration:'03/1234',accentTheme:'SAGE',logoAvailable:true},expiresAt:'2026-10-08T17:26:00Z'},'http://localhost:5173','localhost');
 expect(mail.subject).toBe('Taís Guimarães Bomfim convidou você para o Acolira');
 expect(mail.html).toContain('Taís Psicologia');
 expect(mail.html).toContain('Taís Guimarães Bomfim');
 expect(mail.html).toContain('03/1234');
 expect(mail.html).toContain('Tecnologia Acolira');
 expect(mail.html).toContain('http://taisgb.localhost:5173/accept-invitation#token=opaque');
 expect(mail.html).toContain('http://taisgb.localhost:5173/api/backend/public/professional-spaces/taisgb/logo');
 expect(mail.text).toContain('Acessar espaço de Taís: http://taisgb.localhost:5173/accept-invitation#token=opaque');
 expect(mail.html).not.toContain('javascript:');
});

it('renders a distinct beta template without internal commercial codes',()=>{
 const mail=renderEmail({kind:'invitation',invitationType:'BETA',to:'professional@example.test',token:'opaque'},'https://acolira.example','acolira.example');
 expect(mail.subject).toBe('Seu convite para participar do beta do Acolira');
 expect(mail.html).toContain('Crie sua conta profissional e conheça o ambiente de testes do Acolira.');
 expect(mail.text).toContain('até 4 pacientes');
 expect(mail.html).not.toMatch(/CONVIDADO|checkout|entitlement|feature.flag|ADVANCED|password/);
});

it('reuses the layout for verification, recovery and transactional notifications',()=>{
 for(const kind of ['verify-email','reset-password','confirm-email-change','password-changed','account-closed'] as const){
  const mail=renderEmail({kind,to:'person@example.test',token:'opaque'},'https://acolira.example','acolira.example');
  expect(mail.html).toContain('Um cuidado que continua.');
  expect(mail.text).not.toBe('');
  if(['password-changed','account-closed'].includes(kind))expect(mail.html).not.toContain('opaque');
 }
});
