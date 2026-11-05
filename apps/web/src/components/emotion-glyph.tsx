import { emotionColors } from "@/lib/emotion-colors";
import { EmotionFace } from "./emotion-face";

/** Static official face for records, reports and dashboards. */
export function EmotionGlyph({code, size = 24}: {code: string; size?: number}) {
  return <span style={{color: emotionColors(code).foreground, display: "inline-flex"}} aria-hidden="true"><EmotionFace code={code} size={size} /></span>;
}

export function emotionTone(code: string): "positive" | "neutral" | "sensitive" {
  if (["JOY", "HOPE", "RELIEF", "TRANQUILITY", "AFFECTION"].includes(code)) return "positive";
  if (["ANXIETY", "FEAR", "SADNESS", "LONELINESS"].includes(code)) return "neutral";
  return "sensitive";
}
