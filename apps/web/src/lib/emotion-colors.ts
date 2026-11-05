/** Paleta semântica das 12 emoções oficiais do Acolira.
 * Identidade da emoção é independente do tema do espaço profissional.
 * Não codificar intensidade, diagnóstico ou valência por estas cores.
 */
export type EmotionColors = Readonly<{ foreground: string; background: string; family: string }>;

export const EMOTION_COLORS = {
  JOY: { foreground: "#916000", background: "#FFF2CA", family: "expansao" },
  TRANQUILITY: { foreground: "#2C7863", background: "#E8F5ED", family: "serenidade" },
  ANXIETY: { foreground: "#A9503F", background: "#FBE8E3", family: "alerta" },
  SADNESS: { foreground: "#3F6F9D", background: "#E8F1FA", family: "recolhimento" },
  ANGER: { foreground: "#A83C42", background: "#FBE7E7", family: "tensao" },
  FEAR: { foreground: "#7351A0", background: "#F0E9FA", family: "alerta" },
  GUILT: { foreground: "#866027", background: "#F8F0E1", family: "autoavaliacao" },
  FRUSTRATION: { foreground: "#98552C", background: "#FAECE1", family: "tensao" },
  SHAME: { foreground: "#8D5578", background: "#F7EAF2", family: "autoavaliacao" },
  LONELINESS: { foreground: "#50678A", background: "#EBF0F8", family: "recolhimento" },
  HOPE: { foreground: "#40733C", background: "#EDF5DF", family: "expansao" },
  AFFECTION: { foreground: "#B76E79", background: "#F8ECEF", family: "vinculo" },
  RELIEF: { foreground: "#267885", background: "#E4F5F5", family: "serenidade" },
} as const satisfies Record<string, EmotionColors>;

const NEUTRAL_COLORS: EmotionColors = { foreground: "#526860", background: "#EDF2EF", family: "nao_classificada" };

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
