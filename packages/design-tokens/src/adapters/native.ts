import { semantic } from "../semantic";

/** Mesmas chaves e valores de `colors` em apps/mobile/src/theme/tokens.ts (ainda não substitui). */
export const nativeColors = {
  background: semantic.surface.background,
  surface: semantic.surface.default,
  surfaceMuted: semantic.surface.muted,
  surfaceWarm: semantic.surface.warm,
  primary: semantic.action.primary,
  primaryPressed: semantic.action.primaryPressed,
  primarySoft: semantic.action.primarySoft,
  primaryFaint: semantic.action.primaryFaint,
  text: semantic.text.default,
  textMuted: semantic.text.muted,
  textSubtle: semantic.text.subtle,
  border: semantic.border.default,
  danger: semantic.feedback.danger,
  dangerSoft: semantic.feedback.dangerSoft,
  warning: semantic.feedback.warning,
  warningSoft: semantic.feedback.warningSoft,
  positive: semantic.feedback.positive,
} as const;

export type NativeColors = typeof nativeColors;
