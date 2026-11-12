/**
 * Cores FIXAS do produto (fonte única).
 *
 * Estas cores NÃO seguem o tema do espaço profissional nem a personalização
 * da conta: a identidade de cada emoção é a mesma para todos os usuários, em
 * web e mobile. Não codificam intensidade, diagnóstico nem valência.
 * Não derivar estes valores de accent/themes e não alterá-los sem decisão de produto.
 */
export type FixedEmotionColors = Readonly<{ foreground: string; background: string }>;

/** 13 emoções oficiais, por código. */
export const EMOTION_FIXED_COLORS = {
  JOY: { foreground: "#916000", background: "#FFF2CA" },
  TRANQUILITY: { foreground: "#2C7863", background: "#E8F5ED" },
  ANXIETY: { foreground: "#A9503F", background: "#FBE8E3" },
  SADNESS: { foreground: "#3F6F9D", background: "#E8F1FA" },
  ANGER: { foreground: "#A83C42", background: "#FBE7E7" },
  FEAR: { foreground: "#7351A0", background: "#F0E9FA" },
  GUILT: { foreground: "#866027", background: "#F8F0E1" },
  FRUSTRATION: { foreground: "#98552C", background: "#FAECE1" },
  SHAME: { foreground: "#8D5578", background: "#F7EAF2" },
  LONELINESS: { foreground: "#50678A", background: "#EBF0F8" },
  HOPE: { foreground: "#40733C", background: "#EDF5DF" },
  AFFECTION: { foreground: "#B76E79", background: "#F8ECEF" },
  RELIEF: { foreground: "#267885", background: "#E4F5F5" },
} as const satisfies Record<string, FixedEmotionColors>;

export type EmotionCode = keyof typeof EMOTION_FIXED_COLORS;

/** Cor para emoção não classificada. */
export const EMOTION_FALLBACK_COLORS: FixedEmotionColors = { foreground: "#526860", background: "#EDF2EF" };
