import type { CSSProperties } from "react";
import { BedDouble, BookOpen, Flower2, Footprints, Heart, MoreHorizontal, Users } from "lucide-react";
import type { CareGoal } from "@/lib/types";

/** Identificadores persistidos na API. Alterar somente apresentação, nunca reinterpretar registros. */
export const GOAL_VISUALS = [
  { id: "MEDITATION", label: "Ícone de flor", Icon: Flower2, color: "#805B78", background: "#F1E8F0" },
  { id: "SLEEP", label: "Ícone de cama", Icon: BedDouble, color: "#7565AA", background: "#EEEBF8" },
  { id: "ACTIVITY", label: "Ícone de pegadas", Icon: Footprints, color: "#348B70", background: "#E9F4EE" },
  { id: "SELF_CARE", label: "Ícone de coração", Icon: Heart, color: "#C55C69", background: "#FCEBED" },
  { id: "RELATIONSHIPS", label: "Ícone de pessoas", Icon: Users, color: "#856479", background: "#F5EEF3" },
  { id: "STUDIES", label: "Ícone de livro", Icon: BookOpen, color: "#4B82B5", background: "#EAF1FA" },
  { id: "OTHER", label: "Ícone de reticências", Icon: MoreHorizontal, color: "#71666F", background: "#F4F0F3" },
] as const;

export type GoalVisualId = (typeof GOAL_VISUALS)[number]["id"];
export function goalVisual(visual?: CareGoal["visual"] | null) {
  return GOAL_VISUALS.find(item => item.id === visual) ?? GOAL_VISUALS[6]!;
}

/** Badge ilustrativo. Status e categoria da meta devem ser mostrados em texto separadamente. */
export function GoalVisualIcon({ visual, size = 20, badgeSize = 42, className }: {
  visual?: CareGoal["visual"] | null; size?: number; badgeSize?: number; className?: string;
}) {
  const item = goalVisual(visual);
  const style: CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none",
    width: badgeSize, height: badgeSize, borderRadius: Math.round(badgeSize * .28),
    backgroundColor: item.background, color: item.color,
  };
  return <span className={className} style={style} aria-hidden="true"><item.Icon size={size} strokeWidth={1.8} /></span>;
}
