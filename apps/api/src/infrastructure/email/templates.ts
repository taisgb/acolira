import type { EmailMessage, EmailProfessionalSpace } from './service.js';
import { inlineAssetUrl } from './inline-assets.js';

/**
 * Acolira — transactional email design system (Quiet Clinical).
 *
 * Only presentation is handled here. SMTP, outbox, token generation, validation,
 * access control and all business decisions stay in their existing services.
 * Images are public, non-sensitive assets served by the Next.js frontend.
 */
const COLOR = {
  green: '#245946', dark: '#103D35', ink: '#17353A', body: '#405057',
  muted: '#5C7067', sage: '#EBF2E9', cream: '#F6F8F5', line: '#DEE8DE',
  peach: '#D9A169', white: '#FFFFFF',
} as const;
const font = "Arial,Helvetica,sans-serif";
const accents: Record<EmailProfessionalSpace['accentTheme'], string> = {
  SAGE: '#536c5c', TEAL: '#3f716c', BLUE: '#577387',
  PLUM: '#755f73', TERRACOTTA: '#95654f', NEUTRAL: '#626b66',
};
const escape = (value: string): string => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]!));
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name.trim();
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
  .map((word) => word[0]?.toUpperCase() ?? '').join('') || 'A';
const mailAsset = (_origin: string, filename: Parameters<typeof inlineAssetUrl>[0]): string =>
  inlineAssetUrl(filename);

function professionalOrigin(origin: string, rootDomain: string, slug: string): string {
  const url = new URL(origin);
  url.hostname = `${slug}.${rootDomain}`;
  return url.origin;
}

function professionalIdentity(space: EmailProfessionalSpace, spaceOrigin: string): string {
  const color = accents[space.accentTheme];
  const name = escape(space.spaceName);
  const avatar = space.logoAvailable
    ? `<img src="${escape(new URL(`/api/backend/public/professional-spaces/${encodeURIComponent(space.slug)}/logo`, spaceOrigin).href)}" width="64" height="64" alt="${name}" style="display:block;width:64px;height:64px;border-radius:50%;border:2px solid ${color};object-fit:cover" />`
    : `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="68" height="68" style="border:2px solid ${color};border-radius:50%"><tr><td align="center" style="font-family:${font};color:${color};font-size:20px;font-weight:bold">${escape(initials(space.spaceName))}</td></tr></table>`;
  const registration = space.registration
    ? `<tr><td style="padding-top:3px;font-size:12px;line-height:19px;color:${COLOR.muted};font-family:${font}">${escape(space.registration)}</td></tr>` : '';
  return `<tr><td class="pad" style="padding:4px 40px 20px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${COLOR.cream};border:1px solid ${COLOR.line};border-radius:14px"><tr>
  <td width="86" valign="middle" style="padding:18px 0 18px 20px">${avatar}</td>
  <td valign="middle" style="padding:17px 18px 17px 4px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="font-size:10px;font-weight:bold;letter-spacing:1.7px;color:${COLOR.muted};font-family:${font}">ESPAÇO PROFISSIONAL</td></tr>
    <tr><td style="padding-top:7px;font-size:19px;line-height:24px;font-weight:bold;color:${COLOR.ink};font-family:${font}">${name}</td></tr>
    <tr><td style="padding-top:4px;font-size:13px;line-height:19px;color:${COLOR.body};font-family:${font}">${escape(space.professionalName)}</td></tr>
    ${registration}<tr><td style="padding-top:6px;font-size:11px;color:${COLOR.muted};font-family:${font}">Tecnologia Acolira</td></tr>
  </table></td></tr></table></td></tr>`;
}

type EmailSpec = {
  subject: string; category: string; title: string; description: string;
  illustration: 'password-reset-v2.png' | 'verify-email-v2.png' | 'patient-invite-v2.png'
    | 'welcome-v2.png' | 'activity-v2.png' | 'goal-v2.png' | 'subscription-v2.png'
    | 'security-alert-v2.png' | 'account-updated-v2.png';
  noteTitle: string; noteBody: string; preheader: string;
  actionLabel?: string; afterAction?: string; context?: string; help?: string;
};

function contentFor(message: EmailMessage): EmailSpec {
  const sender = message.senderName?.trim();
  const space = message.kind === 'invitation' && message.invitationType !== 'BETA'
    ? message.professionalSpace : undefined;
  const beta = message.kind === 'invitation' && message.invitationType === 'BETA';
  const invitationSubject = beta ? 'Seu convite para participar do beta do Acolira'
    : sender ? `${sender} convidou você para o Acolira` : 'Seu convite para o Acolira';
  switch (message.kind) {
    case 'invitation': {
      const description = beta
        ? 'Você recebeu um convite para participar do programa beta do Acolira. Conheça a plataforma e contribua com a evolução do produto durante os testes.'
        : space
          ? `${sender || space.professionalName} convidou você para utilizar ${space.spaceName}, seu espaço de acompanhamento emocional no Acolira.`
          : `${sender || 'Uma profissional'} convidou você para se conectar no Acolira e acompanhar sua jornada emocional de forma simples e segura.`;
      const mask = message.to.replace(/^(.).*(@.*)$/, '$1•••$2');
      return {
        subject: invitationSubject, category: beta ? 'PROGRAMA BETA' : 'CONVITE DE VÍNCULO',
        title: beta ? 'Seu convite para conhecer o Acolira'
          : space ? `${sender || space.professionalName} convidou você para seu espaço de acompanhamento`
            : 'Você recebeu um convite para o Acolira',
        description, illustration: 'patient-invite-v2.png',
        preheader: beta ? 'Crie sua conta profissional e conheça o ambiente de testes do Acolira.'
          : space ? `Acesse ${space.spaceName}, o espaço de acompanhamento de ${space.professionalName} no Acolira.`
            : 'Crie sua conta ou entre para aceitar o convite.',
        actionLabel: beta ? 'Criar minha conta profissional'
          : space ? `Acessar espaço de ${firstName(space.professionalName)}` : 'Acessar convite',
        context: beta
          ? 'Seu acesso beta: sem mensalidade durante o período de testes; até 4 pacientes; acesso aos recursos liberados para o beta; conta profissional individual.'
          : `Seu convite${sender ? ` · Enviado por: ${sender}` : ''} · E-mail: ${mask}`,
        help: 'Se você ainda não possui uma conta, poderá criá-la ao abrir o convite. Se já utiliza o Acolira, entre com o mesmo endereço de e-mail que recebeu esta mensagem.',
        noteTitle: 'Um convite pessoal e seguro.',
        noteBody: 'Este convite é pessoal e possui validade limitada. Não compartilhe esta mensagem com outras pessoas.',
      };
    }
    case 'verify-email': return {
      subject: 'Confirme seu e-mail no Acolira', category: 'SUA CONTA',
      title: 'Confirme seu endereço de e-mail',
      description: 'Para concluir a verificação da sua conta, confirme seu endereço de e-mail pelo botão abaixo.',
      illustration: 'verify-email-v2.png', preheader: 'Confirme seu e-mail para continuar no Acolira.',
      actionLabel: 'Confirmar e-mail', afterAction: 'Este link é válido por até 30 minutos após a solicitação.',
      noteTitle: 'Um cuidado que continua.',
      noteBody: 'Se você não solicitou a confirmação, ignore este e-mail e procure o suporte do Acolira.',
    };
    case 'reset-password': return {
      subject: 'Recuperação de senha do Acolira', category: 'SUA CONTA',
      title: 'Recuperação de senha do Acolira',
      description: 'Recebemos uma solicitação relacionada ao acesso à sua conta. Para definir uma nova senha, clique no botão abaixo.',
      illustration: 'password-reset-v2.png', preheader: 'Redefina sua senha de forma segura no Acolira.',
      actionLabel: 'Definir nova senha', afterAction: 'Este link é válido por até 30 minutos após a solicitação.',
      noteTitle: 'Um cuidado que continua.',
      noteBody: 'Se você não reconhece esta solicitação, ignore este e-mail e procure o suporte do Acolira.',
    };
    case 'confirm-email-change': return {
      subject: 'Confirme seu novo e-mail no Acolira', category: 'SUA CONTA',
      title: 'Confirme seu novo endereço de e-mail',
      description: 'Recebemos uma solicitação de alteração do endereço de e-mail da sua conta. Confirme o novo endereço para continuar.',
      illustration: 'verify-email-v2.png', preheader: 'Confirme a alteração do endereço de e-mail da sua conta.',
      actionLabel: 'Confirmar novo e-mail', afterAction: 'Este link é válido por até 30 minutos após a solicitação.',
      noteTitle: 'Sua segurança importa.',
      noteBody: 'Se você não reconhece esta solicitação, ignore este e-mail e procure o suporte do Acolira.',
    };
    case 'password-changed': return {
      subject: 'Senha do Acolira alterada', category: 'SEGURANÇA DA CONTA',
      title: 'Sua senha foi alterada',
      description: 'Sua senha foi alterada. Suas sessões anteriores foram encerradas.',
      illustration: 'security-alert-v2.png', preheader: 'Aviso de segurança da sua conta no Acolira.',
      noteTitle: 'Não reconhece esta alteração?',
      noteBody: 'Procure o suporte do Acolira para proteger sua conta. Nunca compartilhe suas credenciais.',
    };
    case 'email-change-requested': return {
      subject: 'Solicitação de alteração de e-mail no Acolira', category: 'SEGURANÇA DA CONTA',
      title: 'Solicitação de alteração de e-mail',
      description: 'Recebemos uma solicitação para alterar o endereço de e-mail associado à sua conta.',
      illustration: 'security-alert-v2.png', preheader: 'Aviso de alteração de endereço de e-mail.',
      noteTitle: 'Não foi você?',
      noteBody: 'Se você não solicitou esta mudança, procure o suporte do Acolira.',
    };
    case 'email-changed': return {
      subject: 'E-mail do Acolira alterado', category: 'SEGURANÇA DA CONTA',
      title: 'Seu e-mail foi atualizado',
      description: 'O e-mail da sua conta foi alterado. Suas sessões anteriores foram encerradas.',
      illustration: 'account-updated-v2.png', preheader: 'O endereço de e-mail da sua conta foi atualizado.',
      noteTitle: 'Não reconhece esta alteração?',
      noteBody: 'Procure o suporte do Acolira para proteger sua conta.',
    };
    case 'account-closed': return {
      subject: 'Acesso ao Acolira desativado', category: 'SUA CONTA',
      title: 'Seu acesso foi desativado',
      description: 'Seu acesso foi desativado e suas sessões foram encerradas. Os dados foram preservados; esta ação não representa exclusão física. Se foi você, é possível recuperar a conta em até 30 dias pela tela de entrada.',
      illustration: 'account-updated-v2.png', preheader: 'Informação importante sobre o acesso à sua conta.',
      noteTitle: 'Precisa de esclarecimentos?',
      noteBody: 'Entre em contato com o suporte do Acolira sobre sua situação de acesso.',
    };
    case 'account-recovery': return {
      subject: 'Recupere o acesso à sua conta do Acolira', category: 'SUA CONTA',
      title: 'Recuperação de conta encerrada',
      description: 'Recebemos uma solicitação para recuperar o acesso à conta encerrada associada a este endereço. Para continuar, clique no botão abaixo.',
      illustration: 'password-reset-v2.png', preheader: 'Recupere o acesso à sua conta do Acolira.',
      actionLabel: 'Recuperar minha conta', afterAction: 'Este link é válido por até 30 minutos após a solicitação e só pode ser usado uma vez.',
      noteTitle: 'Não foi você?',
      noteBody: 'Se você não reconhece esta solicitação, ignore este e-mail. Nenhuma alteração será feita na sua conta.',
    };
    case 'account-restored': return {
      subject: 'Conta do Acolira reativada', category: 'SEGURANÇA DA CONTA',
      title: 'Sua conta foi reativada',
      description: 'O acesso à sua conta foi recuperado. Suas sessões anteriores continuam encerradas; vínculos, consentimentos e convites anteriores não foram restaurados.',
      illustration: 'security-alert-v2.png', preheader: 'Aviso de segurança da sua conta no Acolira.',
      noteTitle: 'Não reconhece esta alteração?',
      noteBody: 'Procure o suporte do Acolira para proteger sua conta. Nunca compartilhe suas credenciais.',
    };
    case 'account-restored-password-reset': return {
      subject: 'Conta do Acolira reativada com nova senha', category: 'SEGURANÇA DA CONTA',
      title: 'Sua conta foi reativada com uma nova senha',
      description: 'O acesso à sua conta foi recuperado e a senha foi redefinida. Suas sessões anteriores continuam encerradas; vínculos, consentimentos e convites anteriores não foram restaurados.',
      illustration: 'security-alert-v2.png', preheader: 'Aviso de segurança da sua conta no Acolira.',
      noteTitle: 'Não reconhece esta alteração?',
      noteBody: 'Procure o suporte do Acolira para proteger sua conta. Nunca compartilhe suas credenciais.',
    };
  }
  throw new Error('Lifecycle email requires the lifecycle renderer');
}

function layoutHtml(spec: EmailSpec, origin: string, spaceIdentity: string, actionUrl: string | null,
  accent: string, validity: string): string {
  const image = escape(mailAsset(origin, spec.illustration));
  const brandLogo = escape(mailAsset(origin, 'acolira-logo.png'));
  const footerWave = escape(mailAsset(origin, 'footer-wave.png'));
  const preheader = escape(spec.preheader);
  const link = actionUrl ? escape(actionUrl) : '';
  const action = actionUrl && spec.actionLabel ? `<tr><td class="pad" style="padding:8px 40px 0">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${COLOR.cream};border-radius:14px"><tr><td align="center" style="padding:23px 20px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="350" class="cta" style="max-width:100%"><tr><td align="center" bgcolor="${accent}" style="border-radius:9px;background:${accent}">
      <a href="${link}" style="font-family:${font};display:block;padding:16px 20px;text-decoration:none;color:#FFFFFF;font-size:16px;line-height:22px;font-weight:bold;border-radius:9px">${escape(spec.actionLabel)} &nbsp;→</a>
    </td></tr></table>${validity ? `<p style="font-family:${font};font-size:12px;line-height:19px;color:${COLOR.muted};margin:12px 0 0">${escape(validity)}</p>` : ''}
    </td></tr></table></td></tr>` : '';
  const context = spec.context ? `<tr><td class="pad" style="padding:14px 40px 4px"><p style="font-family:${font};font-size:12px;line-height:19px;color:${COLOR.muted};margin:0">${escape(spec.context)}</p></td></tr>` : '';
  const help = spec.help ? `<tr><td class="pad" style="padding:18px 40px 4px"><p style="font-family:${font};font-size:13px;line-height:21px;color:${COLOR.body};margin:0">${escape(spec.help)}</p></td></tr>` : '';
  return `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(spec.subject)}</title>
<!--[if mso]><style>body,table,td,a,h1,p{font-family:Arial,Helvetica,sans-serif!important}</style><![endif]-->
<style>@media only screen and (max-width:620px){.wrapper{width:100%!important;max-width:100%!important}.pad{padding-left:22px!important;padding-right:22px!important}.header-pad{padding:24px 22px!important}.brand-tagline{display:none!important}.hero-copy{display:block!important;width:100%!important;padding-right:0!important}.hero-art{display:block!important;width:100%!important;text-align:center!important;padding-top:14px!important}.hero-art img{width:160px!important;max-width:160px!important;margin:0 auto!important}.headline{font-size:26px!important;line-height:33px!important}.cta{width:100%!important}.footer-pad{padding:0 22px 26px!important}}</style>
</head><body style="margin:0;padding:0;background:${COLOR.cream};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">
<div style="display:none!important;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px">${preheader}&#8199;&#65279;&#847;</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${COLOR.cream};border-collapse:collapse"><tr><td align="center" style="padding:24px 10px 38px">
<!--[if mso]><table role="presentation" align="center" width="600"><tr><td><![endif]-->
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" class="wrapper" style="width:100%;max-width:600px;background:${COLOR.white};border:1px solid ${COLOR.line};border-radius:18px;overflow:hidden;border-collapse:separate">
<tr><td class="header-pad" style="padding:28px 40px 24px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td align="left" valign="middle"><img src="${brandLogo}" alt="Acolira" width="176" height="58" style="display:block;border:0;width:176px;height:58px;max-width:100%"></td>
<td class="brand-tagline" align="right" valign="middle" style="font-family:${font};font-size:12px;line-height:18px;color:${COLOR.muted}">Um cuidado que continua.</td>
</tr></table></td></tr>
<tr><td style="background:${COLOR.sage};height:4px;line-height:4px;font-size:1px;border-bottom:1px solid ${COLOR.line}">&nbsp;</td></tr>
<tr><td class="pad" style="padding:30px 40px 6px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td valign="top" class="hero-copy" style="width:64%;padding-right:7px"><p style="margin:0 0 13px;font-family:${font};font-size:10px;line-height:16px;font-weight:bold;letter-spacing:2.1px;color:${COLOR.muted}">${escape(spec.category)}</p>
<h1 class="headline" style="margin:0 0 16px;font-family:${font};font-size:30px;line-height:38px;letter-spacing:-.7px;color:${COLOR.ink};font-weight:700">${escape(spec.title)}</h1>
<p style="font-family:${font};font-size:15px;line-height:24px;margin:0;color:${COLOR.body}">${escape(spec.description)}</p></td>
<td valign="middle" align="right" class="hero-art" style="width:36%"><img src="${image}" width="188" alt="" style="display:block;border:0;width:188px;max-width:100%;height:auto"></td>
</tr></table></td></tr>
${spaceIdentity}${context}${action}${help}
<tr><td class="pad" style="padding:24px 40px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.sage};border-radius:14px"><tr>
<td width="56" valign="middle" style="padding:19px 0 18px 17px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="42" height="42" style="background:#DDEADD;border-radius:50%"><tr><td align="center" style="font-family:${font};font-size:22px;font-weight:bold;color:${COLOR.dark}">✓</td></tr></table></td>
<td valign="middle" style="padding:18px 16px 18px 10px"><p style="margin:0 0 5px;color:${COLOR.dark};font-family:${font};font-weight:bold;font-size:15px;line-height:22px">${escape(spec.noteTitle)}</p><p style="margin:0;color:${COLOR.body};font-family:${font};font-size:13px;line-height:21px">${escape(spec.noteBody)}</p></td>
</tr></table></td></tr>
<tr><td style="background:${COLOR.dark};font-size:1px;line-height:1px"><img src="${footerWave}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>
<tr><td class="footer-pad" style="padding:0 40px 28px;background:${COLOR.dark}"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td valign="top" style="font-family:${font};font-size:18px;line-height:25px;color:${COLOR.white};font-weight:bold">Acolira<span style="color:${COLOR.peach}"> •</span></td></tr>
<tr><td style="font-family:${font};font-size:12px;line-height:19px;color:#E0EFE5">Um cuidado que continua.</td></tr>
<tr><td style="padding-top:14px;font-family:${font};font-size:12px;line-height:19px;color:#D1E2D7">Não compartilhe senhas, convites ou códigos de acesso. Segurança e privacidade fazem parte do Acolira.</td></tr>
</table></td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}

export function renderEmail(message: EmailMessage, origin: string, rootDomain = 'acolira.com.br') {
  const spec = contentFor(message);
  // eslint-disable-next-line no-control-regex -- sanitização intencional de caracteres de controle
  const subject = spec.subject.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const invite = message.kind === 'invitation';
  const space = invite && message.invitationType !== 'BETA' ? message.professionalSpace : undefined;
  const spaceOrigin = space ? professionalOrigin(origin, rootDomain, space.slug) : origin;
  const actionPath = message.kind === 'invitation' ? '/accept-invitation'
    : message.kind === 'verify-email' ? '/verify-email'
      : message.kind === 'reset-password' ? (message.adminRecovery ? '/admin/reset-password' : '/reset-password')
        : message.kind === 'confirm-email-change' ? '/confirm-email-change'
          : message.kind === 'account-recovery' ? '/recuperar-conta' : null;
  // Keep existing fragment-only tokens. Never place them in the query string or images.
  const actionUrl = actionPath
    ? `${spaceOrigin}${actionPath}#token=${encodeURIComponent(message.token)}` : null;
  const expiry = invite && message.expiresAt && Number.isFinite(new Date(message.expiresAt).getTime())
    ? `Este convite é válido até ${new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bahia',
    }).format(new Date(message.expiresAt))} (horário de Brasília).` : '';
  const validity = expiry || spec.afterAction || '';
  const identity = space ? professionalIdentity(space, spaceOrigin) : '';
  const accent = space ? accents[space.accentTheme] : COLOR.green;
  const text = [
    space ? [space.spaceName, space.professionalName, space.registration || '', 'Tecnologia Acolira'].filter(Boolean).join('\n') : '',
    spec.title, spec.description, spec.context,
    actionUrl && spec.actionLabel ? `${spec.actionLabel}: ${actionUrl}` : '', validity,
    spec.help, spec.noteTitle, spec.noteBody,
    'O Acolira trata segurança e privacidade como parte da arquitetura do produto.',
    'Acolira — Um cuidado que continua.',
  ].filter(Boolean).join('\n\n');
  const html = layoutHtml(spec, origin, identity, actionUrl, accent, validity);
  return { subject, text, html };
}


/**
 * Templates de eventos operacionais futuros. Não dispara e-mails nem altera
 * preferências de notificações, vínculos, plano ou fluxos do trabalhador SMTP.
 * Integre os disparos somente quando houver regra de negócio/autorização
 * aprovada e configuração de envio habilitada no backend.
 */
export type LifecycleEmailMessage =
  | {kind: 'welcome'; recipientRole: 'PATIENT' | 'PSYCHOLOGIST'; actionPath: string}
  | {kind: 'goal-assigned' | 'activity-assigned'; actionPath: string}
  | {kind: 'subscription-expiring' | 'trial-expiring'; actionPath: string; daysRemaining?: number};

export function renderLifecycleEmail(message: LifecycleEmailMessage, origin: string) {
  // Action links must remain on the configured app origin; no arbitrary redirects.
  if (!message.actionPath.startsWith('/') || message.actionPath.startsWith('//') ||
      /[\\\r\n\t]/.test(message.actionPath)) {
    throw new Error('Invalid lifecycle email path');
  }
  const actionUrl = new URL(message.actionPath, origin);
  if (!['http:', 'https:'].includes(actionUrl.protocol) ||
      actionUrl.origin !== new URL(origin).origin || actionUrl.username || actionUrl.password) {
    throw new Error('Invalid lifecycle email destination');
  }
  if ('daysRemaining' in message && message.daysRemaining !== undefined &&
      (!Number.isSafeInteger(message.daysRemaining) || message.daysRemaining < 0 || message.daysRemaining > 3650)) {
    throw new Error('Invalid days remaining');
  }
  let spec: EmailSpec;
  switch (message.kind) {
    case 'welcome': spec = {
      subject: 'Boas-vindas ao Acolira', category: 'BOAS-VINDAS',
      title: 'Sua conta foi criada com sucesso!',
      description: message.recipientRole === 'PSYCHOLOGIST'
        ? 'Sua conta está pronta. Acesse seu espaço profissional e organize seus acompanhamentos.'
        : 'Sua conta está pronta. Registre como você está se sentindo, no seu ritmo.',
      illustration: 'welcome-v2.png', preheader: 'Seu espaço no Acolira está pronto.',
      actionLabel: 'Acessar o Acolira', noteTitle: 'Um cuidado que continua.',
      noteBody: 'Uma experiência simples, acolhedora e segura para o seu dia a dia.',
    }; break;
    case 'goal-assigned': spec = {
      subject: 'Uma nova meta está disponível no Acolira', category: 'NOVA META',
      title: 'Você tem uma nova meta',
      description: 'Uma nova meta está disponível para você. Consulte os detalhes no Acolira quando for oportuno.',
      illustration: 'goal-v2.png', preheader: 'Confira uma atualização no seu acompanhamento.',
      actionLabel: 'Ver meta no Acolira', noteTitle: 'No seu ritmo.',
      noteBody: 'Você pode acompanhar seus próximos passos com tranquilidade.',
    }; break;
    case 'activity-assigned': spec = {
      subject: 'Uma nova atividade está disponível no Acolira', category: 'NOVA ATIVIDADE',
      title: 'Uma atividade foi indicada para você',
      description: 'Uma nova atividade está disponível em seu espaço. Acesse o Acolira para consultar as orientações.',
      illustration: 'activity-v2.png', preheader: 'Confira uma atualização no seu acompanhamento.',
      actionLabel: 'Acessar atividade', noteTitle: 'Um cuidado que continua.',
      noteBody: 'Consulte as atividades em seu espaço quando for oportuno para você.',
    }; break;
    case 'subscription-expiring':
    case 'trial-expiring': {
      const days = message.daysRemaining;
      const expiring = message.kind === 'trial-expiring';
      const label = expiring ? 'Seu período de teste' : 'Sua assinatura';
      const remaining = days === undefined ? 'está próximo do fim'
        : days === 0 ? 'termina hoje'
          : `termina em ${days} ${days === 1 ? 'dia' : 'dias'}`;
      spec = {
        subject: expiring ? 'Seu período de teste do Acolira está terminando'
          : 'Sua assinatura do Acolira está próxima do vencimento',
        category: expiring ? 'PERÍODO DE TESTE' : 'SEU PLANO',
        title: expiring ? 'Seu teste está terminando' : 'Sua assinatura vence em breve',
        description: `${label} ${remaining}. Consulte os detalhes e as opções disponíveis em seu espaço profissional.`,
        illustration: 'subscription-v2.png', preheader: `Atualização sobre ${label.toLowerCase()} no Acolira.`,
        actionLabel: 'Consultar meu plano', noteTitle: 'Planeje seu próximo passo.',
        noteBody: 'Informações sobre sua assinatura estão disponíveis apenas em sua conta profissional.',
      }; break;
    }
  }
  const html = layoutHtml(spec, origin, '', actionUrl.href, COLOR.green, spec.afterAction || '');
  const text = [spec.title, spec.description, `${spec.actionLabel}: ${actionUrl.href}`,
    spec.noteTitle, spec.noteBody, 'Acolira — Um cuidado que continua.'].join('\n\n');
  return {subject: spec.subject, html, text};
}
