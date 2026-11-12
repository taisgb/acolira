/**
 * Linguagem de apresentação da Biblioteca Terapêutica.
 * Não altera condições de execução, validação clínica, nem payloads da API.
 */
import type { ToolDefinition, ToolField, ToolPredicate, ToolStep } from "@/lib/types";

export const TOOL_PHASE_LABELS: Record<string, string> = {
  MAIN: "Atividade principal",
  PLAN: "Planejamento",
  REVIEW: "Revisão da atividade",
  CREATE: "Criação do cartão",
  USE: "Uso do cartão",
};

/** Evita repetir as etapas em cada seção quando a fase consta na condição da etapa. */
export function stepInPhase(step: ToolStep, phase: string, phases: string[]): boolean {
  if (step.config.phase) return step.config.phase === phase;
  const stageConditions = step.condition?.all.filter((item) => item.source === "session" && item.key === "phase") ?? [];
  if (stageConditions.length > 0) {
    return stageConditions.every((predicate) => {
      if (predicate.op === "eq") return predicate.value === phase;
      if (predicate.op === "in" && Array.isArray(predicate.value)) return predicate.value.includes(phase);
      return false;
    });
  }
  return phases.length <= 1 || phase === phases[0];
}

const CONFIG_DESCRIPTIONS: Record<string, (value: unknown) => string> = {
  allowScheduling: () => "A opção de agendamento está habilitada na indicação.",
  showMatrix: () => "A comparação entre alternativas está habilitada na indicação.",
  reviewEnabled: () => "A revisão da atividade está habilitada na indicação.",
  negotiationEnabled: () => "A etapa de negociação está habilitada na indicação.",
  rounds: (value) => `A indicação foi configurada com ${String(value)} rodadas.`,
};

function optionLabel(field: ToolField | null | undefined, value: unknown): string | null {
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (field?.kind === "choice") return field.options.find((option) => option.id === value)?.label ?? null;
  return typeof value === "string" && /^[\d]+$/.test(value) ? value : null;
}

function humanPredicate(predicate: ToolPredicate, definition: ToolDefinition): string | null {
  if (predicate.source === "session") {
    if (predicate.key === "phase") return null; // A seção já informa a fase em português.
    if (predicate.key === "sourceAvailable") {
      return predicate.value === true
        ? "Quando a atividade parte de um registro emocional já realizado."
        : "Quando a atividade começa sem um registro emocional anterior.";
    }
    return "Quando as condições de abertura da atividade forem atendidas.";
  }

  if (predicate.source === "config") {
    return CONFIG_DESCRIPTIONS[predicate.key]?.(predicate.value) ?? "Conforme as configurações da indicação.";
  }

  const previous = definition.steps.find((step) => step.key === predicate.key);
  if (!previous) return "Conforme as respostas anteriores da atividade.";
  const question = `“${previous.title}”`;
  if (predicate.op === "exists") return `Quando a pergunta ${question} for respondida.`;
  if (predicate.op === "missing") return `Quando a pergunta ${question} ainda não tiver resposta.`;

  const values = (Array.isArray(predicate.value) ? predicate.value : [predicate.value])
    .map((value) => optionLabel(previous.config.answer, value));
  if (values.length && values.every((value) => value !== null)) {
    return `Quando a resposta à pergunta ${question} for ${values.map((value) => `“${value}”`).join(" ou ")}.`;
  }
  // Nunca mostrar IDs técnicos de alternativas (por exemplo: nao-ou-desproporcional).
  return `Conforme a resposta dada à pergunta ${question}.`;
}

/**
 * Descreve as condições apenas para orientação da psicóloga.
 * As decisões sobre visibilidade continuam sendo tomadas pelo motor da ferramenta.
 */
export function humanStepCondition(step: ToolStep, definition: ToolDefinition): string | null {
  if (!step.condition) return null;
  const conditions = step.condition.all
    .map((item) => humanPredicate(item, definition))
    .filter((item): item is string => !!item);
  // Não repetir a fase nem revelar condições internas de implementação.
  return conditions.length ? conditions.join(" ") : null;
}
