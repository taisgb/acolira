/** Compatibility helpers. Session screens send the full mutation, including drafts. */
import type { ToolDefinition, ToolStep } from "@/lib/types";
import { applicable, visibleSteps, mutation } from "@/features/tools/model/tool-runtime";
export { displayValue } from "@/features/tools/model/tool-runtime";
export type ToolValues = Record<string, unknown>;
export const isStepApplicable = (step: ToolStep, answers: ToolValues, configuration: ToolValues, session: ToolValues) => applicable(step, answers, configuration, session);
export const applicableSteps = (definition: ToolDefinition, answers: ToolValues, configuration: ToolValues, phase: string, sourceEmotionalRecordId: string | null = null, sourceAvailable = true) => visibleSteps(definition, answers, configuration, phase, sourceEmotionalRecordId, sourceAvailable);
export const answerPayload = (definition: ToolDefinition, answers: ToolValues, configuration: ToolValues, phase: string, sourceEmotionalRecordId: string | null = null) => mutation(definition, answers, configuration, phase, [], sourceEmotionalRecordId).answers;
export const mutationAnswerPayload = (definition: ToolDefinition, answers: ToolValues, configuration: ToolValues, phase: string, stored: { stepId: string; key: string; value: unknown }[], sourceEmotionalRecordId: string | null = null) => mutation(definition, answers, configuration, phase, stored, sourceEmotionalRecordId).answers;
