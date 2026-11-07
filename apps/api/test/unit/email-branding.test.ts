import { describe, expect, it } from 'vitest';
import { inlineAssetUrl, getEmailAssetAttachments } from '../../src/infrastructure/email/inline-assets.js';
import { renderEmail } from '../../src/infrastructure/email/templates.js';
import type { EmailMessage } from '../../src/infrastructure/email/service.js';

const origin = 'https://app.acolira.example';
const base = { to: 'pessoa@example.test', token: 'opaque' };

const allKinds: EmailMessage['kind'][] = [
  'verify-email', 'invitation', 'reset-password', 'password-changed',
  'confirm-email-change', 'email-change-requested', 'email-changed', 'account-closed',
];

describe('Acolira — sistema visual dos e-mails', () => {
  it.each(allKinds)('aplica identidade institucional em %s sem imagens de terceiros', (kind) => {
    const rendered = renderEmail({ ...base, kind }, origin);
    expect(rendered.subject).toBeTruthy();
    expect(rendered.text).toBeTruthy();
    expect(rendered.html).toContain('max-width:600px');
    expect(rendered.html).toContain(inlineAssetUrl('acolira-logo.png'));
    expect(rendered.html).toContain(inlineAssetUrl('footer-wave.png'));
    expect(rendered.html).toContain('#103D35');
    expect(rendered.html).not.toMatch(/<img\b[^>]*\bsrc=["']https?:\/\//i);
    expect(rendered.html).not.toContain('#8a5d4a');
    expect(rendered.html).not.toMatch(/<script|<iframe|<link\s/i);
    expect(rendered.html).toContain('Um cuidado que continua.');
    expect(rendered.html).toContain('role="presentation"');
    expect(rendered.html).not.toContain('Dra.');
    expect(rendered.html).not.toContain('assets.example');
  });

  it.each(['reset-password', 'verify-email', 'confirm-email-change'] as const)(
    'não expõe tokens na consulta ou nas imagens em %s', (kind) => {
      const rendered = renderEmail({ ...base, kind }, origin);
      expect(rendered.text).toContain('#token=opaque');
      expect(rendered.text).not.toContain('?token=');
      expect(rendered.html).not.toMatch(/<img[^>]+src=["\']cid:[^"\']*token/i);
      expect(rendered.text).toContain('até 30 minutos');
    },
  );

  it.each(['password-changed', 'email-change-requested', 'email-changed', 'account-closed'] as const)(
    'não inclui link de ação em aviso informativo %s', (kind) => {
      const rendered = renderEmail({ ...base, kind }, origin);
      expect(rendered.text).not.toContain('opaque');
      expect(rendered.text).not.toContain('http');
      expect(rendered.html).not.toContain('#token=');
      expect(rendered.html).not.toContain('<a href=');
    },
  );

  it('mantém a identidade profissional no convite e a URL no subdomínio correto', () => {
    const rendered = renderEmail({
      ...base, kind: 'invitation', senderName: 'Maria <Test>',
      professionalSpace: {
        slug: 'maria', spaceName: 'Consultório <Maria>', professionalName: 'Maria Silva',
        registration: 'CRP 03/12345', accentTheme: 'PLUM', logoAvailable: true,
      },
    }, 'http://localhost:5173', 'localhost');
    expect(rendered.html).toContain('Consultório &lt;Maria&gt;');
    expect(rendered.html).not.toContain('Consultório <Maria>');
    expect(rendered.html).toContain('http://maria.localhost:5173/accept-invitation#token=opaque');
    expect(rendered.html).toContain('http://maria.localhost:5173/api/backend/public/professional-spaces/maria/logo');
    expect(rendered.html).toContain('#755f73');
    expect(rendered.html).toContain('Tecnologia Acolira');
    expect(rendered.html).toContain('CRP 03/12345');
  });

  it('preserva a comunicação especial dos convites beta', () => {
    const rendered = renderEmail({ ...base, kind: 'invitation', invitationType: 'BETA' }, origin);
    expect(rendered.text).toContain('até 4 pacientes');
    expect(rendered.html).toContain('PROGRAMA BETA');
    expect(rendered.html).not.toMatch(/CONVIDADO|ADVANCED|checkout/);
  });

  it('remove quebras de linha e caracteres de controle do assunto', () => {
    const rendered = renderEmail({
      ...base, kind: 'invitation', senderName: 'João\r\nBcc:outro@example.test',
    }, origin);
    expect(rendered.subject).not.toMatch(/[\r\n]/);
    expect(rendered.html).not.toContain('<script');
  });
});

import { renderLifecycleEmail } from '../../src/infrastructure/email/templates.js';

describe('Templates de ciclo de vida — sem habilitar envio', () => {
  it.each([
    {kind:'welcome',recipientRole:'PATIENT',actionPath:'/'},
    {kind:'welcome',recipientRole:'PSYCHOLOGIST',actionPath:'/'},
    {kind:'goal-assigned',actionPath:'/goals'},
    {kind:'activity-assigned',actionPath:'/tools'},
    {kind:'subscription-expiring',actionPath:'/professional/billing',daysRemaining:3},
    {kind:'trial-expiring',actionPath:'/professional/billing',daysRemaining:1},
  ] as const)('prepara uma mensagem sem dados clínicos para $kind', (request) => {
    const rendered = renderLifecycleEmail(request, origin);
    expect(rendered.html).toContain(inlineAssetUrl('acolira-logo.png'));
    expect(rendered.text).toContain('Acolira — Um cuidado que continua.');
    expect(rendered.html).not.toContain('diagnóstico');
    expect(rendered.html).not.toContain('anotação clínica');
    expect(rendered.text).toContain('https://app.acolira.example/');
  });

  it.each(['//evil.test/path','/\\evil.test/path','https://evil.test','/abc\nBcc:evil.test'])(
    'rejeita destinos externos e malformados: %s', (actionPath) => {
      expect(() => renderLifecycleEmail({kind: 'goal-assigned', actionPath}, origin)).toThrow();
    },
  );

  it('rejeita prazos negativos ou não inteiros', () => {
    expect(() => renderLifecycleEmail({kind:'trial-expiring',actionPath:'/',daysRemaining:-1}, origin)).toThrow();
    expect(() => renderLifecycleEmail({kind:'subscription-expiring',actionPath:'/',daysRemaining:1.5}, origin)).toThrow();
  });
});


describe('Ilustrações de e-mail v2 aprovadas', () => {
  it.each([
    ['invitation','patient-invite-v2.png'],
    ['verify-email','verify-email-v2.png'],
    ['reset-password','password-reset-v2.png'],
    ['confirm-email-change','verify-email-v2.png'],
    ['password-changed','security-alert-v2.png'],
    ['email-change-requested','security-alert-v2.png'],
    ['email-changed','account-updated-v2.png'],
    ['account-closed','account-updated-v2.png'],
  ] as const)('exibe a ilustração correspondente em %s', (kind, expected) => {
    const rendered = renderEmail({...base, kind}, origin);
    expect(rendered.html).toContain(inlineAssetUrl(expected));
  });

  it.each([
    [{kind:'welcome',recipientRole:'PATIENT',actionPath:'/'},'welcome-v2.png'],
    [{kind:'goal-assigned',actionPath:'/goals'},'goal-v2.png'],
    [{kind:'activity-assigned',actionPath:'/tools'},'activity-v2.png'],
    [{kind:'subscription-expiring',actionPath:'/professional/billing',daysRemaining:3},'subscription-v2.png'],
    [{kind:'trial-expiring',actionPath:'/professional/billing',daysRemaining:2},'subscription-v2.png'],
  ] as const)('preserva os envios desativados do modelo %s', (message, expected) => {
    const rendered = renderLifecycleEmail(message, origin);
    expect(rendered.html).toContain(inlineAssetUrl(expected));
    expect(rendered.html).not.toContain('nome do paciente');
  });
});


describe('Verificação CID — anexos de imagem', () => {
  it.each([
    ['reset-password', 'password-reset-v2.png'],
    ['verify-email', 'verify-email-v2.png'],
    ['invitation', 'patient-invite-v2.png'],
    ['password-changed', 'security-alert-v2.png'],
  ] as const)('anexa exatamente as 3 imagens corretas em %s', async (kind, expected) => {
    const rendered = renderEmail({ ...base, kind }, origin);
    const attachments = await getEmailAssetAttachments(rendered.html);
    expect(attachments).toHaveLength(3);
    expect(attachments.map((attachment) => attachment.filename)).toEqual([
      'acolira-logo.png', 'footer-wave.png', expected,
    ]);
    const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    for (const attachment of attachments) {
      expect(rendered.html).toContain(`src="cid:${attachment.cid}"`);
      expect(attachment.contentType).toBe('image/png');
      expect(attachment.contentDisposition).toBe('inline');
      expect(attachment.content.subarray(0, 8).equals(pngMagic)).toBe(true);
    }
    expect(rendered.html).not.toContain('/email-assets/');
  });
});
