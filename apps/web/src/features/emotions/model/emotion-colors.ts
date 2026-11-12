/** Paleta semântica das 13 emoções oficiais do Acolira.
 * Identidade da emoção é independente do tema do espaço profissional.
 * Não codificar intensidade, diagnóstico ou valência por estas cores.
 */
import { EMOTION_FALLBACK_COLORS, EMOTION_FIXED_COLORS, type EmotionCode } from "@acolira/design-tokens/fixed";

export type EmotionColors = Readonly<{ foreground: string; background: string; family: string }>;

const FAMILIES = {
  JOY: "expansao",
  TRANQUILITY: "serenidade",
  ANXIETY: "alerta",
  SADNESS: "recolhimento",
  ANGER: "tensao",
  FEAR: "alerta",
  GUILT: "autoavaliacao",
  FRUSTRATION: "tensao",
  SHAME: "autoavaliacao",
  LONELINESS: "recolhimento",
  HOPE: "expansao",
  AFFECTION: "vinculo",
  RELIEF: "serenidade",
} as const satisfies Record<EmotionCode, string>;

/** Cores vêm de `@acolira/design-tokens/fixed` (fonte única, fixas); aqui só a família. */
export const EMOTION_COLORS = Object.fromEntries(
  (Object.keys(FAMILIES) as EmotionCode[]).map((code) => [code, { ...EMOTION_FIXED_COLORS[code], family: FAMILIES[code] }]),
) as { readonly [C in EmotionCode]: { readonly foreground: (typeof EMOTION_FIXED_COLORS)[C]["foreground"]; readonly background: (typeof EMOTION_FIXED_COLORS)[C]["background"]; readonly family: (typeof FAMILIES)[C] } };

const NEUTRAL_COLORS: EmotionColors = { ...EMOTION_FALLBACK_COLORS, family: "nao_classificada" };

/** Preferir o código oficial retornado por /emotions. */
export function emotionColors(code: string | null | undefined): EmotionColors {
  return EMOTION_COLORS[code as keyof typeof EMOTION_COLORS] ?? NEUTRAL_COLORS;
}

/** Usado exclusivamente onde a API fornece o nome, e não o código (ex.: analytics). */
export function emotionColorsByName(name: string | null | undefined): EmotionColors {
  const normalized = (name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const code = emotionCodeByName[normalized];
  return emotionColors(code);
}

const emotionCodeByName: Record<string, keyof typeof EMOTION_COLORS> = {
  "alegria": "JOY",
  "tranquilidade": "TRANQUILITY",
  "ansiedade": "ANXIETY",
  "tristeza": "SADNESS",
  "raiva": "ANGER",
  "medo": "FEAR",
  "culpa": "GUILT",
  "frustracao": "FRUSTRATION",
  "vergonha": "SHAME",
  "solidao": "LONELINESS",
  "esperanca": "HOPE",
  "alivio": "RELIEF",
  "afeto": "AFFECTION",
};
