import { emotionColors } from "@/features/emotions/model/emotion-colors";

/**
 * Carinhas oficiais (direção Vínculo): corpo em arco, olhos em ponto que piscam e boca/sobrancelhas
 * próprias de cada emoção. A emoção selecionada pisca em ciclo; ao passar o mouse a carinha dá um pulo.
 * Movimento só com `prefers-reduced-motion: no-preference` (ver 37-vinculo-shell.css).
 */
const SMILE = "M19 36 Q28 43 37 36";
const SOFT = "M21 37 Q28 40 35 37";
const FROWN = "M20 40 Q28 33 36 40";
const FLAT = "M21 38 H35";
const OPEN = "M25 37 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0";
const WAVY = "M20 38 Q24 35 28 38 T36 38";
const RAISED = "M16 22 Q21 19 25 21 M31 21 Q35 19 40 22";
const ANGRY = "M16 20 L25 24 M40 20 L31 24";
const WORRIED = "M16 24 L25 20 M40 24 L31 20";
const CHEEKS = "M14 36 h4 M38 36 h4";

type Shape = { mouth: string; brows: string; bg: string; ink: string; detail?: string };

const SHAPES: Record<string, Shape> = {
  JOY: { mouth: SMILE, brows: "", bg: "#F5E3A8", ink: "#6B5410" },
  TRANQUILITY: { mouth: SOFT, brows: "", bg: "#CFE5DB", ink: "#2F5646" },
  ANXIETY: { mouth: WAVY, brows: WORRIED, bg: "#F2DAC0", ink: "#7A4B1C" },
  SADNESS: { mouth: FROWN, brows: WORRIED, bg: "#D3E0F0", ink: "#2F4C74" },
  ANGER: { mouth: FROWN, brows: ANGRY, bg: "#F0CFCA", ink: "#7A2F28" },
  FEAR: { mouth: OPEN, brows: WORRIED, bg: "#E1DAEE", ink: "#4F4272" },
  GUILT: { mouth: FROWN, brows: "", bg: "#EADFCB", ink: "#6B5530" },
  FRUSTRATION: { mouth: FLAT, brows: ANGRY, bg: "#F2D9C8", ink: "#7A4326" },
  SHAME: { mouth: WAVY, brows: "", bg: "#EDD6E2", ink: "#6B3454" },
  LONELINESS: { mouth: FLAT, brows: "", bg: "#D9DDEC", ink: "#3E4A74" },
  HOPE: { mouth: SMILE, brows: RAISED, bg: "#DDEBC6", ink: "#47602A" },
  RELIEF: { mouth: SOFT, brows: RAISED, bg: "#CDE8E6", ink: "#2B5F5B" },
  AFFECTION: { mouth: SMILE, brows: "", bg: "#F2D5DC", ink: "#7A2F4A", detail: CHEEKS },
};

/** Cor de traço da emoção (a mesma da carinha), para pontos de intensidade e outros detalhes. */
export function faceInk(code: string) {
  return SHAPES[code]?.ink ?? emotionColors(code).foreground;
}

export function EmotionFace({ code, selected = false, size = 48 }: { code: string; selected?: boolean; size?: number }) {
  const known = SHAPES[code];
  const colors = emotionColors(code);
  const face: Shape = known ?? { mouth: SOFT, brows: "", bg: colors.background, ink: colors.foreground };
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      className={selected ? "emotion-face is-selected" : "emotion-face"}
      fill="none"
      stroke={face.ink}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 46 V28 A23 23 0 0 1 51 28 V46 Q51 51 46 51 H10 Q5 51 5 46 Z" fill={face.bg} stroke="none" />
      {face.brows && <path className="face-brows" d={face.brows} />}
      <g className="face-eyes">
        <circle cx="21" cy="29" r="2.2" fill={face.ink} stroke="none" />
        <circle cx="35" cy="29" r="2.2" fill={face.ink} stroke="none" />
      </g>
      <path className="face-mouth" d={face.mouth} />
      {face.detail && <path d={face.detail} opacity=".5" />}
    </svg>
  );
}
