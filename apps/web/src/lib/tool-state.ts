import type { ToolSession } from "./types";
export type Values = Record<string, unknown>;
export function visibleToolSteps(session: ToolSession, answers: Values, phase = session.phase) {
  const context: Values = { phase, sourceEmotionalRecordId: session.sourceEmotionalRecordId };
  return session.definition.steps.filter(step => (step.condition?.all ?? []).every(p => {
    const source = p.source === "answer" ? answers : p.source === "config" ? session.configuration : context;
    const value = Object.hasOwn(source, p.key) ? source[p.key] : undefined;
    if (p.op === "exists") return value !== undefined && value !== null;
    if (p.op === "missing") return value === undefined || value === null;
    if (p.op === "eq") return value === p.value;
    return Array.isArray(p.value) && typeof value === "string" && p.value.includes(value);
  })).sort((a,b) => a.order - b.order);
}
export function toolMutationAnswers(session: ToolSession, answers: Values, phase = session.phase) {
  const active = new Set(visibleToolSteps(session, answers, phase).map(s => s.key));
  return session.definition.steps.filter(s => s.config.answer !== null).flatMap(s => {
    if (!active.has(s.key)) return session.answers.some(a => a.key === s.key) ? [{ stepId: s.id, value: null }] : [];
    if (Object.hasOwn(answers, s.key)) return [{ stepId: s.id, value: answers[s.key] ?? null }];
    return [];
  });
}
/** Acknowledge only fields unchanged since the request snapshot. */
export function remainingDraft(current: Values, snapshot: Values): Values {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => !Object.hasOwn(snapshot, key) || value !== snapshot[key]));
}
