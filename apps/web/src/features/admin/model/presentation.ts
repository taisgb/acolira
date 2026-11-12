
export type Row = Record<string, unknown>;

export const columns: Record<string, [string, string][]> = {
  users: [
    ["display_name", "Nome"],
    ["email", "E-mail"],
    ["role", "Perfil"],
    ["status", "Status"],
  ],
  subscriptions: [
    ["plan_code", "Plano"],
    ["status", "Status"],
    ["amount", "Valor"],
    ["current_period_end", "Fim do período"],
  ],
  plans: [
    ["name", "Plano"],
    ["kind", "Tipo"],
    ["patient_limit", "Limite de pacientes"],
  ],
  relationships: [
    ["patient_id", "Paciente (ID)"],
    ["psychologist_id", "Profissional (ID)"],
    ["status", "Status"],
    ["started_at", "Início"],
  ],
  invitations: [
    ["psychologist_id", "Profissional (ID)"],
    ["status", "Status"],
    ["expires_at", "Expiração"],
  ],
  audit: [
    ["action", "Ação"],
    ["resource_type", "Recurso"],
    ["actor_user_id", "Responsável (ID)"],
    ["created_at", "Data"],
  ],
};

export const titles: Record<string, string> = {
  users: "Pessoas",
  subscriptions: "Assinaturas",
  plans: "Planos",
  relationships: "Vínculos",
  invitations: "Convites",
  audit: "Auditoria",
};

export const descriptions: Record<string, string> = {
  users: "Contas cadastradas e status de acesso à plataforma.",
  subscriptions: "Planos ativos, períodos de teste e acessos internos.",
  plans: "Configuração operacional dos planos cadastrados.",
  relationships: "Vínculos entre profissionais e pacientes, sem acesso ao conteúdo clínico.",
  invitations: "Convites administrativos e participação no Programa Beta.",
  audit: "Registro de ações administrativas e eventos operacionais.",
};

export const planLabels: Record<string, string> = {
  ESSENTIAL: "Essencial",
  PROFESSIONAL: "Profissional",
  ADVANCED: "Avançado",
  BETA: "Beta",
  GUEST: "Convidado",
  TRIAL: "Teste",
};

export const planKindLabels: Record<string, string> = {
  PUBLIC: "Público",
  INTERNAL: "Interno",
  SYSTEM: "Sistema",
};

export const emptyStates: Record<string, [string, string]> = {
  users: ["Nenhuma conta encontrada", "As contas cadastradas aparecerão aqui."],
  subscriptions: ["Nenhuma assinatura encontrada", "Assinaturas e acessos internos aparecerão aqui."],
  plans: ["Nenhum plano encontrado", "Os planos configurados aparecerão aqui."],
  relationships: ["Nenhum vínculo encontrado", "Os vínculos entre profissionais e pacientes aparecerão aqui."],
  invitations: ["Nenhum convite encontrado", "Convites enviados pela administração aparecerão aqui."],
  audit: ["Nenhum evento de auditoria", "As ações administrativas auditadas aparecerão aqui."],
};
