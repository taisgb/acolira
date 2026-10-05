import type { ToolDefinition, ToolField, ToolStep } from "./types";

export type ToolValues = Record<string, unknown>;

export function isStepApplicable(
  step: ToolStep,
  answers: ToolValues,
  configuration: ToolValues,
  session: ToolValues,
) {
  return (step.condition?.all ?? []).every((predicate) => {
    const source = predicate.source === "answer" ? answers : predicate.source === "config" ? configuration : session;
    const value = source[predicate.key];
    if (predicate.op === "exists") return value !== undefined && value !== null;
    if (predicate.op === "missing") return value === undefined || value === null;
    if (predicate.op === "eq") return value === predicate.value;
    return Array.isArray(predicate.value) && typeof value === "string" && predicate.value.includes(value);
  });
}

export function applicableSteps(definition: ToolDefinition, answers: ToolValues, configuration: ToolValues, phase: string, sourceEmotionalRecordId: string | null = null) {
  const session = { phase, sourceEmotionalRecordId };
  return definition.steps
    .filter((step) => isStepApplicable(step, answers, configuration, session))
    .sort((a, b) => a.order - b.order);
}

function record(value: unknown): value is ToolValues {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function persistable(field: ToolField, value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (field.kind === "text") return typeof value === "string" && value.length >= field.min && value.length <= field.max && (field.min === 0 || Boolean(value.trim()));
  if (field.kind === "number") return typeof value === "number" && Number.isFinite(value) && value >= field.min && value <= field.max && (!field.integer || Number.isInteger(value));
  if (field.kind === "boolean") return typeof value === "boolean";
  if (field.kind === "choice") return typeof value === "string" && field.options.some((option) => option.id === value);
  if (field.kind === "emotion" || field.kind === "reference") return typeof value === "string" && Boolean(value);
  if (field.kind === "date_time") return typeof value === "string" && !Number.isNaN(Date.parse(value));
  if (field.kind === "list") return Array.isArray(value) && value.length >= field.min && value.length <= field.max && value.every((item) => persistable(field.item, item));
  if (field.kind === "object") {
    if (!record(value)) return false;
    let filled = 0;
    for (const item of field.fields) {
      const next = value[item.key];
      if (next === undefined) { if (item.required) return false; continue; }
      if (!persistable(item.field, next)) return false;
      filled += 1;
    }
    return filled >= field.minFilled;
  }
  return false;
}

export function answerPayload(definition: ToolDefinition, answers: ToolValues, configuration: ToolValues, phase: string, sourceEmotionalRecordId: string | null = null) {
  return applicableSteps(definition, answers, configuration, phase, sourceEmotionalRecordId).flatMap((step) => {
    const field = step.config.answer;
    if (!field) return [];
    const value = answers[step.key];
    if (step.config.repeatBy) {
      const markers = answers[step.config.repeatBy];
      if (!Array.isArray(markers) || !record(value)) return [];
      const mapped: ToolValues = {};
      for (const [index, marker] of markers.entries()) {
        const row = record(marker) ? marker : null;
        const markerId = typeof marker === "string" ? marker : String(row?.id ?? index);
        if (persistable(field, value[markerId])) mapped[markerId] = value[markerId];
      }
      return Object.keys(mapped).length ? [{ stepId: step.id, value: mapped }] : [];
    }
    return persistable(field, value) ? [{ stepId: step.id, value }] : [];
  });
}

export function mutationAnswerPayload(
  definition: ToolDefinition,
  answers: ToolValues,
  configuration: ToolValues,
  phase: string,
  stored: { stepId: string; key: string; value: unknown }[],
  sourceEmotionalRecordId: string | null = null,
) {
  const active = new Set(applicableSteps(definition, answers, configuration, phase, sourceEmotionalRecordId).map((step) => step.key));
  const payload = answerPayload(definition, answers, configuration, phase, sourceEmotionalRecordId);
  const included = new Set(payload.map((item) => item.stepId));
  for (const old of stored) {
    if (!active.has(old.key) && !included.has(old.stepId)) payload.push({ stepId: old.stepId, value: null });
  }
  return payload;
}

export function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(displayValue).join(" · ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key}: ${displayValue(item)}`)
      .join("\n");
  }
  return String(value);
}
