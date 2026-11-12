import type { ToolSession } from "@/lib/types";
import { visibleSteps, mutation } from "@/features/therapeutic-tools/model/tool-runtime";
export type Values = Record<string, unknown>;
export function visibleToolSteps(session: ToolSession, answers: Values, phase = session.phase) {
  return visibleSteps(session.definition, answers, session.configuration, phase, session.sourceEmotionalRecordId, session.sourceContext?.status === "AVAILABLE");
}
/** Use the full mutation in a session save to include incomplete draft input. */
export function toolMutationAnswers(session: ToolSession, answers: Values, phase = session.phase) {
  return mutation(session.definition, answers, session.configuration, phase, session.answers, session.sourceEmotionalRecordId, session.sourceContext?.status === "AVAILABLE", session.artifactContent || {}).answers;
}
/** Acknowledge only fields unchanged since the request snapshot. */
export function remainingDraft(current: Values, snapshot: Values): Values {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => !Object.hasOwn(snapshot, key) || value !== snapshot[key]));
}
