/** Authenticated informational explanations. Never contains patient or diagnostic data. */
export type PsychoeducationEntry = {
  kind: 'MAIN_EMOTION' | 'VARIANT'; emotionId: string; variantId: string | null; name: string;
  shortDescription: string; expandedDescription: string; everydayExample: string;
  reflectionPrompt: string; differentiation: string;
};
export type PsychoeducationResult = {
  version: string | null; enabled: boolean; entries: PsychoeducationEntry[];
};
