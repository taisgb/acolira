import type { FeedbackRetentionSimulation } from "@/lib/types";

// Retention is PHASE 1 (simulation only). Phase 2 (deletion) is not implemented; prerequisites: legal validation,
// backup retention (initial target 30 days) and a restore test. Deadlines are owned by the database, never here.
export const RETENTION_SIMULATION_NOTICE = "Simulação. Nenhum relato é removido automaticamente.";

const purgeDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

/** Predicted removal date for one item, or null when the report is not subject to retention. */
export function formatPurgeDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : purgeDate.format(date);
}

export type RetentionMetric = { key: string; label: string; value: number; hint: string };

/** Summary cards: how many texts would be removed today by rule and in the next 30 days. */
export function retentionMetrics(summary: FeedbackRetentionSimulation["summary"]): RetentionMetric[] {
  return [
    {
      key: "now-resolved",
      label: "Removidos hoje (resolvidos)",
      value: summary.wouldPurgeNowByRule.RESOLVED_90D,
      hint: `${summary.resolvedDays} dias após resolução ou rejeição`,
    },
    {
      key: "now-new",
      label: "Removidos hoje (novos)",
      value: summary.wouldPurgeNowByRule.NEW_180D,
      hint: `${summary.newDays} dias sem triagem`,
    },
    {
      key: "next-30",
      label: "Nos próximos 30 dias",
      value: summary.dueNext30Days,
      hint: `${summary.dueNext30DaysByRule.RESOLVED_90D} resolvidos, ${summary.dueNext30DaysByRule.NEW_180D} novos`,
    },
  ];
}

/** Confere o formato mínimo do resumo antes de exibir métricas; resposta inválida vira erro local do bloco. */
export function hasRetentionSummary(value: FeedbackRetentionSimulation | null | undefined): value is FeedbackRetentionSimulation {
  const summary = value?.summary;
  return Boolean(summary) && typeof summary!.wouldPurgeNowByRule === "object" && summary!.wouldPurgeNowByRule !== null
    && typeof summary!.dueNext30DaysByRule === "object" && summary!.dueNext30DaysByRule !== null;
}
