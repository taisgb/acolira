import type { EmailMessage,EmailProfessionalSpace } from './service.js';

const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const accents:Record<EmailProfessionalSpace['accentTheme'],string>={SAGE:'#536c5c',TEAL:'#3f716c',BLUE:'#577387',PLUM:'#755f73',TERRACOTTA:'#95654f',NEUTRAL:'#626b66'};
const firstName=(name:string)=>name.trim().split(/\s+/)[0]||name.trim();
const initials=(name:string)=>name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]?.toUpperCase()??'').join('').slice(0,2)||'A';

function professionalOrigin(origin:string,rootDomain:string,slug:string) {
 const url=new URL(origin);
 url.hostname=`${slug}.${rootDomain}`;
 return url.origin;
}

function professionalIdentity(space:EmailProfessionalSpace,spaceOrigin:string) {
 const accent=accents[space.accentTheme];
 const logo=space.logoAvailable
  ? `<img src="${escape(`${spaceOrigin}/api/backend/public/professional-spaces/${space.slug}/logo`)}" width="72" height="72" alt="${escape(space.spaceName)}" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:50%;border:2px solid ${accent};margin:0 auto">`
  : `<div role="img" aria-label="${escape(space.spaceName)}" style="width:68px;height:68px;line-height:68px;border-radius:50%;border:2px solid ${accent};margin:0 auto;text-align:center;font-size:20px;font-weight:700;color:${accent}">${escape(initials(space.spaceName))}</div>`;
 const registration=space.registration?`<div style="margin-top:5px;font-size:13px;color:#708078">${escape(space.registration)}</div>`:'';
 return `<div style="text-align:center;padding:4px 0 22px">${logo}<div style="margin-top:18px;font-size:11px;letter-spacing:2.2px;font-weight:700;color:#51665c">ESPAÇO PROFISSIONAL</div><div style="margin-top:8px;font-family:Georgia,'Times New Roman',serif;font-size:27px;line-height:1.2;color:#243d33">${escape(space.spaceName)}</div><div style="margin-top:7px;font-size:15px;color:#66776f">${escape(space.professionalName)}</div>${registration}<div style="margin-top:16px;font-size:12px;color:#98a29c">Tecnologia Acolira</div></div>`;
}

export function renderEmail(message:EmailMessage,origin:string,rootDomain='acolira.com.br') {
 const invite=message.kind==='invitation',beta=invite&&message.invitationType==='BETA';
 const sender=message.senderName?.trim();
 const space=invite&&!beta?message.professionalSpace:undefined;
 const spaceOrigin=space?professionalOrigin(origin,rootDomain,space.slug):origin;
 const accent=space?accents[space.accentTheme]:'#355e4f';
 const subjects:Record<EmailMessage['kind'],string>={invitation:beta?'Seu convite para participar do beta do Acolira':sender?`${sender} convidou você para o Acolira`:
 'Seu convite para o Acolira','verify-email':'Confirme seu e-mail no Acolira','reset-password':'Recuperação de senha do Acolira','confirm-email-change':
 'Confirme seu novo e-mail no Acolira','password-changed':'Senha do Acolira alterada','email-change-requested':'Solicitação de alteração de e-mail no Acolira',
 'email-changed':'E-mail do Acolira alterado','account-closed':'Acesso ao Acolira desativado'};
 const subject=subjects[message.kind].replace(/[\r\n]/g,' ');
 const preheader=invite?(beta?'Crie sua conta profissional e conheça o ambiente de testes do Acolira.':space?`Acesse ${space.spaceName},
  o espaço de acompanhamento de ${space.professionalName} no Acolira.`:'Crie sua conta ou entre para aceitar o convite.'):'Informações sobre a segurança da sua conta no Acolira.';
 const title=invite?(beta?'Seu convite para conhecer o Acolira':space?`${sender||space.professionalName} convidou você para seu espaço de acompanhamento`:
  'Você recebeu um convite para o Acolira'):subject;
 const description=invite?(beta?
  'Você recebeu um convite para participar do programa beta do Acolira. Durante este período, você poderá conhecer e testar os principais recursos da plataforma e contribuir com a evolução do produto.':space?`${sender||space.professionalName} convidou você para utilizar ${space.spaceName}, um espaço de acompanhamento emocional no Acolira.`: `${sender||'Um profissional'} convidou você para se conectar no Acolira. O Acolira é um espaço para registrar como você está se sentindo ao longo dos dias e organizar informações que podem apoiar suas conversas em terapia.`)
  :message.kind==='account-closed'?'Seu acesso foi desativado e suas sessões foram encerradas. Os dados foram preservados; esta ação não representa exclusão física.'
  :message.kind==='password-changed'?'Sua senha foi alterada. Suas sessões anteriores foram encerradas.'
  :message.kind==='email-changed'?'O e-mail da sua conta foi alterado. Suas sessões anteriores foram encerradas.':'Recebemos uma solicitação relacionada ao acesso à sua conta. Se você não reconhece esta ação, procure o suporte do Acolira.';
 const action=['invitation','verify-email','reset-password','confirm-email-change'].includes(message.kind);
 const path=invite?'/accept-invitation':message.kind==='verify-email'?'/verify-email':message.kind==='reset-password'?'/reset-password':'/confirm-email-change';
 const link=action?`${spaceOrigin}${path}#token=${encodeURIComponent(message.token)}`:null;
 const cta=invite?(beta?'Criar minha conta profissional':space?`Acessar espaço de ${firstName(space.professionalName)}`:'Acessar convite'):message.kind==='reset-password'
 ?'Definir nova senha':'Confirmar e-mail';
 const mask=message.to.replace(/^(.).*(@.*)$/,'$1•••$2');
 const context=beta?'Seu acesso beta: sem mensalidade durante o período de testes; até 4 pacientes; acesso aos recursos liberados para o beta; conta profissional individual.'
 :invite?`Seu convite${sender?` · Enviado por: ${sender}`:''} · E-mail: ${mask}`:'Um cuidado que continua.';
 const help=invite?'Se você ainda não possui uma conta, poderá criá-la ao abrir o convite. Se já utiliza o Acolira, entre com o mesmo endereço de e-mail que recebeu esta mensagem.':'';
 const validity=message.expiresAt?`Este convite é válido até ${new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',
  timeStyle:'short',timeZone:'America/Bahia'}).format(new Date(message.expiresAt))} (horário de Brasília).`:'';
 const security=invite?'Este convite é pessoal e possui validade limitada. Não compartilhe esta mensagem com outras pessoas.'
 :'Não compartilhe seus dados de acesso. Se você não reconhece esta solicitação, ignore o link e procure o suporte do Acolira.';
 const text=[space?`${space.spaceName}\n${space.professionalName}${space.registration?`\n${space.registration}`:''}\nTecnologia Acolira`:
  null,title,description,context,link?`${cta}: ${link}`:'',help,validity,security,'O Acolira trata segurança e privacidade como parte da arquitetura do produto.','Acolira — Um cuidado que continua.'].filter(Boolean).join('\n\n');
 const identity=space?professionalIdentity(space,spaceOrigin):'';
 const html=`<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"></head><body style="margin:0;background:#f6f8f3;color:#294238;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden">${escape(preheader)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #dce4da;border-radius:14px"><tr><td style="padding:32px 24px"><div style="font-size:28px;font-weight:bold;color:#8a5d4a">acolira</div>${identity}${space?'<hr style="border:0;border-top:1px solid #e3e5df;margin:0 0 26px">':''}<p style="font-size:12px;letter-spacing:2px;margin-top:${space?'0':'32px'}">${beta?'PROGRAMA BETA':invite?'SEU CONVITE':'SUA CONTA'}</p><h1 style="font-size:26px;line-height:1.3">${escape(title)}</h1><p style="font-size:16px;line-height:1.7">${escape(description)}</p><div style="background:#edf2e8;border:1px solid #dce4da;border-radius:10px;padding:20px;line-height:1.7">${escape(context)}</div>${link?`<table role="presentation" width="100%" style="margin:24px 0"><tr><td align="center" bgcolor="${accent}" style="border-radius:8px"><a href="${escape(link)}" style="display:block;padding:16px;color:#fff;text-decoration:none;font-size:16px;font-weight:bold">${escape(cta)}</a></td></tr></table>`:''}<p style="line-height:1.7;color:#50645c">${escape(help)}</p><p style="line-height:1.6">${escape(validity)}</p><hr style="border:0;border-top:1px solid #dce4da;margin:28px 0"><p style="font-size:14px;line-height:1.7">${escape(security)}</p><p style="font-size:13px;line-height:1.7;color:#50645c">O Acolira trata segurança e privacidade como parte da arquitetura do produto.</p><p style="font-size:14px;margin-top:28px">${space?'Tecnologia Acolira':'Acolira'}<br>${space?'Um cuidado que continua.':'Um cuidado que continua.'}</p></td></tr></table></td></tr></table></body></html>`;
 return {subject,text,html};
}
