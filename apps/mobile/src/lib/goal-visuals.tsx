import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import type { CareGoal } from "@/lib/types";

/** Mesmos identificadores e cores do catálogo web; ícones equivalentes em Ionicons. */
export const GOAL_VISUALS = [
  { id: "MEDITATION", label: "Ícone de flor", icon: "flower-outline", color: "#805B78", background: "#F1E8F0" },
  { id: "SLEEP", label: "Ícone de cama", icon: "bed-outline", color: "#7565AA", background: "#EEEBF8" },
  { id: "ACTIVITY", label: "Ícone de pegadas", icon: "footsteps-outline", color: "#348B70", background: "#E9F4EE" },
  { id: "SELF_CARE", label: "Ícone de coração", icon: "heart-outline", color: "#C55C69", background: "#FCEBED" },
  { id: "RELATIONSHIPS", label: "Ícone de pessoas", icon: "people-outline", color: "#856479", background: "#F5EEF3" },
  { id: "STUDIES", label: "Ícone de livro", icon: "book-outline", color: "#4B82B5", background: "#EAF1FA" },
  { id: "OTHER", label: "Ícone de reticências", icon: "ellipsis-horizontal", color: "#71666F", background: "#F4F0F3" },
] as const;
export type GoalVisualId = (typeof GOAL_VISUALS)[number]["id"];
export function goalVisual(visual?: CareGoal["visual"] | null) {
  return GOAL_VISUALS.find(item => item.id === visual) ?? GOAL_VISUALS[6]!;
}
export function GoalVisualIcon({ visual, size = 20, badgeSize = 42 }: {
  visual?: CareGoal["visual"] | null; size?: number; badgeSize?: number;
}) {
  const item = goalVisual(visual);
  return <View accessible={false} importantForAccessibility="no" style={{
    width: badgeSize, height: badgeSize, borderRadius: Math.round(badgeSize * .28),
    justifyContent: "center", alignItems: "center", flexShrink: 0, backgroundColor: item.background,
  }}><Ionicons name={item.icon} color={item.color} size={size}/></View>;
}
