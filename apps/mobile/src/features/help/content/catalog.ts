export type HelpRole = "PATIENT" | "PSYCHOLOGIST";
export type HelpItem = { id: string; question: string; answer: string; keywords?: string[]; supportCategory: string };
export type HelpGroup = { id: string; title: string; icon: string; items: HelpItem[] };
export type HelpCategory = { id: string; label: string };

export const supportTypes: Record<HelpRole, HelpCategory[]> = {
  PATIENT: [
    { id: "account", label: "Acesso à conta" },
    { id: "records", label: "Registro de emoções e histórico" },
    { id: "relationship", label: "Vínculo com a psicóloga" },
    { id: "activities", label: "Metas e atividades" },
    { id: "technical", label: "Problema técnico" },
    { id: "privacy", label: "Privacidade e dados" },
    { id: "other", label: "Outros assuntos" },
  ],
  PSYCHOLOGIST: [
    { id: "account", label: "Conta profissional" },
    { id: "patients", label: "Pacientes e convites" },
    { id: "monitoring", label: "Acompanhamento e relatórios" },
    { id: "activities", label: "Metas e ferramentas" },
    { id: "space", label: "Espaço profissional" },
    { id: "billing", label: "Planos e pagamentos" },
    { id: "technical", label: "Problema técnico" },
    { id: "security", label: "Segurança e privacidade" },
    { id: "other", label: "Outros assuntos" },
  ],
};

export const helpCatalog: Record<HelpRole, HelpGroup[]> = {
  PATIENT: [
    { id: "getting-started", title: "Primeiros passos", icon: "compass-outline", items: [
      { id:"p-start-1", question:"O que é o Acolira?", answer:"O Acolira é uma plataforma de acompanhamento emocional que ajuda você a registrar seus sentimentos, acompanhar mudanças ao longo do tempo e organizar informações importantes para seu processo terapêutico.", supportCategory:"other" },
      { id:"p-start-2", question:"Preciso pagar para utilizar o Acolira?", answer:"Não. O Acolira é gratuito para pacientes. Você não precisa contratar planos nem realizar pagamentos para utilizar os recursos disponíveis.", supportCategory:"other" },
      { id:"p-start-3", question:"Posso usar o Acolira sem ter uma psicóloga vinculada?", answer:"Sim. Você pode registrar suas emoções mesmo sem um vínculo. Se estabelecer um vínculo depois, poderá escolher quais registros anteriores deseja compartilhar, conforme as opções disponíveis.", supportCategory:"relationship" },
      { id:"p-start-4", question:"Como me vinculo à minha psicóloga?", answer:"Sua psicóloga pode enviar um convite. Ao recebê-lo, entre na sua conta ou faça seu cadastro e siga as instruções para confirmar o vínculo.", supportCategory:"relationship" },
    ]},
    { id:"emotions", title:"Registro de emoções", icon:"heart-outline", items:[
      { id:"p-emotion-1", question:"Como faço um registro emocional?", answer:"Acesse a área de registro, escolha a emoção que melhor representa o que está sentindo, indique a intensidade e, se desejar, acrescente um comentário sobre o momento.", supportCategory:"records" },
      { id:"p-emotion-2", question:"Posso registrar mais de uma emoção por dia?", answer:"Sim. Você pode realizar registros em diferentes momentos do dia, sempre que desejar.", supportCategory:"records" },
      { id:"p-emotion-3", question:"E se eu não conseguir identificar minha emoção?", answer:"Explore as emoções e suas descrições para encontrar aquela que mais se aproxima do que está sentindo. Não é necessário identificar tudo imediatamente.", supportCategory:"records" },
      { id:"p-emotion-4", question:"Preciso registrar minhas emoções todos os dias?", answer:"Não. O registro emocional é uma ferramenta de apoio ao autoconhecimento. Você pode utilizá-la conforme suas necessidades, sem obrigação de registrar diariamente.", supportCategory:"records" },
    ]},
    { id:"history", title:"Histórico emocional", icon:"time-outline", items:[
      { id:"p-history-1", question:"Onde encontro meus registros anteriores?", answer:"Acesse Histórico para consultar seus registros e acompanhar suas emoções ao longo do tempo.", supportCategory:"records" },
      { id:"p-history-2", question:"Minha psicóloga consegue visualizar meus registros?", answer:"A psicóloga com vínculo ativo pode consultar os registros autorizados, de acordo com as permissões e os limites de compartilhamento definidos na plataforma.", supportCategory:"privacy" },
      { id:"p-history-3", question:"Minha psicóloga pode visualizar registros anteriores ao vínculo?", answer:"O histórico anterior não é compartilhado automaticamente. Você escolhe o período que deseja autorizar no acompanhamento.", supportCategory:"privacy" },
    ]},
    { id:"therapy", title:"Acompanhamento terapêutico", icon:"people-outline", items:[
      { id:"p-therapy-1", question:"Para que serve \"Para falar na próxima sessão\"?", answer:"Essa área permite registrar pensamentos, acontecimentos e assuntos que você deseja abordar em terapia. Textos e áudios são compartilhados com a psicóloga enquanto o vínculo estiver ativo e dentro do histórico autorizado. Não são anotações exclusivamente privadas. Ao encerrar o vínculo, a profissional perde o acesso, mas você continua com seus itens.", supportCategory:"privacy" },
      { id:"p-therapy-2", question:"O que são metas terapêuticas?", answer:"São objetivos de acompanhamento definidos pela sua psicóloga. Você pode visualizar as metas e registrar seu progresso conforme a frequência estabelecida.", supportCategory:"activities" },
      { id:"p-therapy-3", question:"O que são atividades terapêuticas?", answer:"São ferramentas e exercícios que auxiliam na reflexão e no autoconhecimento. Algumas podem ser realizadas de forma independente e outras são indicadas pela psicóloga.", supportCategory:"activities" },
      { id:"p-therapy-4", question:"O Acolira substitui o acompanhamento psicológico?", answer:"Não. O Acolira é uma ferramenta complementar. Ele não substitui o atendimento, a avaliação ou as orientações de profissionais de saúde.", supportCategory:"other" },
    ]},
    { id:"privacy", title:"Conta e privacidade", icon:"shield-checkmark-outline", items:[
      { id:"p-privacy-1", question:"Como altero meus dados pessoais?", answer:"Abra Perfil e selecione Editar perfil e Dados pessoais. Você também encontra a opção de alterar a senha em Privacidade e segurança.", supportCategory:"account" },
      { id:"p-privacy-1b", question:"Posso alterar o e-mail da minha conta?", answer:"Sim. Abra Perfil, Privacidade e segurança e escolha Alterar e-mail. Informe o novo endereço e sua senha atual; enviaremos um link de confirmação ao novo e-mail e um aviso ao antigo. Ao abrir o link, o Acolira pede que você toque em Confirmar (se o aplicativo não abrir, use o navegador). Ao confirmar, você entra novamente em todos os dispositivos.", supportCategory:"account" },
      { id:"p-privacy-2", question:"Esqueci minha senha. O que faço?", answer:"Na tela de entrada, selecione a recuperação de senha e siga as instruções enviadas ao e-mail cadastrado.", supportCategory:"account" },
      { id:"p-privacy-3", question:"Como minhas informações são protegidas?", answer:"O Acolira utiliza autenticação, controles de autorização e regras de acesso para restringir a visualização das informações às situações permitidas.", supportCategory:"privacy" },
      { id:"p-privacy-4", question:"Como posso solicitar ajuda sobre meus dados pessoais?", answer:"Na Central de Ajuda, toque em Preciso de ajuda e escolha Privacidade e dados. Evite informar senhas ou detalhes clínicos na mensagem.", supportCategory:"privacy" },
    ]},
  ],
  PSYCHOLOGIST: [
    { id:"getting-started", title:"Primeiros passos", icon:"compass-outline", items:[
      { id:"r-start-1", question:"Como começo a utilizar o Acolira?", answer:"Crie sua conta profissional, conclua as informações solicitadas e configure seu perfil. Depois, convide pacientes para começar o acompanhamento.", supportCategory:"account" },
      { id:"r-start-2", question:"Posso acessar pelo celular e computador?", answer:"Sim. O Acolira oferece experiências mobile e web para psicólogas, com a mesma conta e dados sincronizados.", supportCategory:"account" },
      { id:"r-start-3", question:"Como atualizo minhas informações profissionais?", answer:"Acesse Perfil e utilize as opções de conta profissional e Espaço Profissional disponíveis na plataforma.", supportCategory:"account" },
    ]},
    { id:"patients", title:"Pacientes e convites", icon:"people-outline", items:[
      { id:"r-patient-1", question:"Como adiciono um paciente?", answer:"Acesse Pacientes e utilize a opção de convite. Informe os dados solicitados e siga as instruções para enviá-lo.", supportCategory:"patients" },
      { id:"r-patient-2", question:"Meu paciente não recebeu o convite. O que faço?", answer:"Confira o endereço de e-mail, oriente a verificação da pasta de spam e consulte a situação do convite no Acolira.", supportCategory:"patients" },
      { id:"r-patient-3", question:"Como acompanho a situação de um convite?", answer:"Acesse a área de convites para consultar o status e as ações disponíveis.", supportCategory:"patients" },
      { id:"r-patient-4", question:"Posso acessar pacientes de outras psicólogas?", answer:"Não. Cada profissional pode acessar somente os pacientes vinculados e autorizados à própria conta.", supportCategory:"security" },
      { id:"r-patient-5", question:"O que acontece quando um vínculo é encerrado?", answer:"A profissional perde o acesso aos registros, textos e áudios da área Para falar na próxima sessão por aquele vínculo. O paciente mantém seus itens na própria conta; a exclusão definitiva segue a política aplicável.", supportCategory:"security" },
    ]},
    { id:"tracking", title:"Acompanhamento emocional", icon:"pulse-outline", items:[
      { id:"r-track-1", question:"Como visualizo os registros emocionais de um paciente?", answer:"Acesse Pacientes, selecione quem está em acompanhamento e consulte os registros disponibilizados conforme as permissões vigentes.", supportCategory:"monitoring" },
      { id:"r-track-2", question:"Como funcionam os gráficos e indicadores?", answer:"Eles organizam emoções, frequência dos registros e tendências ao longo do tempo. São instrumentos de apoio e não representam diagnóstico automático.", supportCategory:"monitoring" },
      { id:"r-track-3", question:"Posso visualizar registros anteriores ao vínculo?", answer:"Somente quando o paciente autoriza o compartilhamento, respeitando o período e os limites definidos.", supportCategory:"monitoring" },
      { id:"r-track-4", question:"Como gerar relatórios de acompanhamento?", answer:"Acesse o acompanhamento do paciente e procure o relatório disponível para sua conta e modalidade de plano.", supportCategory:"monitoring" },
    ]},
    { id:"tools", title:"Metas e ferramentas", icon:"checkbox-outline", items:[
      { id:"r-tool-1", question:"Como defino uma meta terapêutica?", answer:"Acesse o acompanhamento do paciente, selecione Metas e configure o objetivo e a frequência.", supportCategory:"activities" },
      { id:"r-tool-2", question:"Como indico uma atividade terapêutica?", answer:"Na biblioteca de ferramentas, escolha uma atividade elegível para sua modalidade e utilize a opção de indicação ao paciente.", supportCategory:"activities" },
      { id:"r-tool-3", question:"Posso acompanhar o progresso das metas?", answer:"Sim. Os check-ins de acompanhamento ficam disponíveis no perfil profissional conforme as permissões da plataforma.", supportCategory:"activities" },
    ]},
    { id:"space", title:"Espaço profissional", icon:"color-palette-outline", items:[
      { id:"r-space-1", question:"O que é o Espaço Profissional?", answer:"É sua área de identificação e apresentação no Acolira, com opções de personalização de acordo com os recursos da conta.", supportCategory:"space" },
      { id:"r-space-2", question:"Como personalizo meu espaço?", answer:"Abra as configurações do Espaço Profissional e ajuste apresentação, identidade visual e links conforme os recursos disponíveis no seu plano.", supportCategory:"space" },
      { id:"r-space-3", question:"Todos os planos oferecem a mesma personalização?", answer:"Não. Os recursos variam conforme o plano. Modalidades internas, como BETA e CONVIDADO, podem incluir funcionalidades avançadas; consulte os benefícios exibidos na conta.", supportCategory:"space" },
    ]},
    { id:"plans", title:"Planos e assinaturas", icon:"card-outline", items:[
      { id:"r-plan-1", question:"Como funciona o período de teste?", answer:"Profissionais elegíveis podem usar o Acolira durante um período de teste. O prazo e as condições atuais aparecem em Plano e pagamentos.", supportCategory:"billing" },
      { id:"r-plan-2", question:"Onde consulto meu plano?", answer:"Acesse Perfil e Plano e pagamentos para ver sua modalidade, benefícios e limites.", supportCategory:"billing" },
      { id:"r-plan-3", question:"O que acontece quando o período de teste termina?", answer:"Os recursos sujeitos à assinatura passam a depender de uma modalidade elegível. Consulte Plano e pagamentos para verificar as opções disponíveis.", supportCategory:"billing" },
      { id:"r-plan-4", question:"Meus pacientes precisam pagar?", answer:"Não. O Acolira é gratuito para pacientes. Os planos e assinaturas são destinados às profissionais.", supportCategory:"billing" },
    ]},
    { id:"security", title:"Segurança e privacidade", icon:"shield-checkmark-outline", items:[
      { id:"r-sec-0", question:"Posso alterar o e-mail da minha conta?", answer:"Sim. Abra Perfil, Segurança e escolha Alterar e-mail. Informe o novo endereço e sua senha atual; enviaremos um link de confirmação ao novo e-mail e um aviso ao antigo. Ao abrir o link, toque em Confirmar (se o aplicativo não abrir, use o navegador). Todas as sessões serão encerradas e você entrará novamente com o novo e-mail.", supportCategory:"account" },
      { id:"r-sec-1", question:"Como o Acolira protege as informações dos pacientes?", answer:"A plataforma utiliza autenticação, autorização e isolamento entre contas para restringir o acesso às informações autorizadas.", supportCategory:"security" },
      { id:"r-sec-2", question:"Posso compartilhar minha conta com outra profissional?", answer:"Não. Cada profissional deve utilizar a própria conta para manter a segurança e a rastreabilidade dos acessos.", supportCategory:"security" },
      { id:"r-sec-3", question:"O que faço se identificar uma possível falha de segurança?", answer:"Abra Preciso de ajuda, escolha Segurança e privacidade e descreva o ocorrido sem incluir senhas, tokens ou detalhes clínicos desnecessários.", supportCategory:"security" },
    ]},
  ],
};

export function normalizeHelpSearch(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}
export function filterHelpGroups(groups: HelpGroup[], search: string): HelpGroup[] {
  const query = normalizeHelpSearch(search);
  if (!query) return groups;
  return groups.map(group => ({ ...group, items: group.items.filter(item =>
    normalizeHelpSearch([group.title, item.question, item.answer, ...(item.keywords ?? [])].join(" ")).includes(query)
  )})).filter(group => group.items.length > 0);
}
