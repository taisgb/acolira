"use client";

export function Status({ value }: { value: string }) {
  const labels: Record<string, string> = {
    ACTIVE: "Ativo",
    PENDING: "Pendente",
    ACCEPTED: "Aceito",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
    ENDED: "Encerrado",
    REVOKED: "Revogado",
    TRIALING: "Período de teste",
    GUEST: "Convidado",
    BETA: "Beta",
    PAST_DUE: "Pagamento pendente",
    BLOCKED: "Bloqueado",
    OK: "Em funcionamento",
    IDLE: "Aguardando tarefas",
    DISABLED: "Desativado",
    STOPPED: "Parado",
    OFFLINE: "Sem sinal",
    STALLED: "Sem progresso",
    DEGRADED: "Atenção",
    RUNNING: "Em execução",
    STARTING: "Iniciando",
    IN_PROGRESS: "Em andamento",
    COMPLETED: "Concluída",
    ABANDONED: "Encerrada",
    CANCELLED: "Cancelada",
    ARCHIVED: "Arquivado",
    SUSPENDED: "Suspenso",
    PATIENT: "Paciente",
    PSYCHOLOGIST: "Profissional",
    ADMIN: "Administração",
    NEW: "Novo",
    REVIEWING: "Em análise",
    PLANNED: "Planejado",
    RESOLVED: "Resolvido",
    REJECTED: "Não será implementado",
  };
  return (
    <span
      className={
        "badge " +
        (["ACTIVE", "OK", "ACCEPTED", "TRIALING", "BETA", "RESOLVED"].includes(value)
          ? "positive"
          : "")
      }
    >
      {labels[value] || value}
    </span>
  );
}
