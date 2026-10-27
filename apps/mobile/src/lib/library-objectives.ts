import type { ComponentProps } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";

export const MOBILE_LIBRARY_OBJECTIVES = [
  { id: "regulacao", label: "Regular emoções" },
  { id: "autoconhecimento", label: "Autoconhecimento" },
  { id: "pensamentos", label: "Pensamentos" },
  { id: "decisoes", label: "Decisões e ações" },
  { id: "relacionamentos", label: "Relacionamentos" },
  { id: "autocuidado", label: "Autocuidado" },
] as const;
export type MobileObjective = "todas" | (typeof MOBILE_LIBRARY_OBJECTIVES)[number]["id"];
type IoniconName = ComponentProps<typeof Ionicons>["name"];
type ObjectiveId = Exclude<MobileObjective, "todas">;

// Catalog codes are internal only. Tool contents and rights still come from the API.
const PRESENTATION: Record<string, { icon: IoniconName; primary: ObjectiveId; related: ObjectiveId[] }> = {
  "SG-001": { icon: "pulse-outline", primary: "regulacao", related: ["autocuidado"] },
  "SG-002": { icon: "eye-outline", primary: "regulacao", related: [] },
  "SG-003": { icon: "radio-button-on-outline", primary: "regulacao", related: ["autoconhecimento"] },
  "SG-004": { icon: "body-outline", primary: "regulacao", related: ["autoconhecimento"] },
  "SG-005": { icon: "pause-circle-outline", primary: "regulacao", related: ["autocuidado"] },
  "TCC-001": { icon: "bulb-outline", primary: "pensamentos", related: ["autoconhecimento"] },
  "TCC-002": { icon: "footsteps-outline", primary: "decisoes", related: [] },
  "TCC-003": { icon: "list-outline", primary: "decisoes", related: [] },
  "ACT-001": { icon: "cloud-outline", primary: "pensamentos", related: ["regulacao"] },
  "ACT-002": { icon: "compass-outline", primary: "decisoes", related: ["autoconhecimento"] },
  "ACT-003": { icon: "trail-sign-outline", primary: "decisoes", related: ["autoconhecimento"] },
  "DBT-001": { icon: "hand-left-outline", primary: "regulacao", related: ["decisoes"] },
  "DBT-002": { icon: "swap-horizontal-outline", primary: "decisoes", related: ["regulacao"] },
  "DBT-003": { icon: "chatbubbles-outline", primary: "relacionamentos", related: [] },
  "GES-001": { icon: "eye-outline", primary: "autoconhecimento", related: ["regulacao"] },
  "GES-002": { icon: "body-outline", primary: "autoconhecimento", related: ["regulacao"] },
  "GES-003": { icon: "git-compare-outline", primary: "autoconhecimento", related: ["pensamentos"] },
  "TE-001": { icon: "layers-outline", primary: "autoconhecimento", related: [] },
  "TE-002": { icon: "heart-outline", primary: "autoconhecimento", related: ["autocuidado", "relacionamentos"] },
  "TE-003": { icon: "bookmark-outline", primary: "autocuidado", related: ["regulacao"] },
};

export function libraryMobileIcon(code?: string, fallbackName?: string): IoniconName {
  const known = code ? PRESENTATION[code] : undefined;
  if (known) return known.icon;
  const normalized = (fallbackName || "").toLocaleLowerCase("pt-BR");
  if (normalized.includes("respira")) return "pulse-outline";
  if (normalized.includes("pensamento")) return "bulb-outline";
  return "book-outline";
}

export function matchesMobileLibraryObjective(code: string, objective: MobileObjective) {
  if (objective === "todas") return true;
  const item = PRESENTATION[code];
  return !!item && (item.primary === objective || item.related.includes(objective));
}

export function mobileLibrarySearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

/** Primary objective is the SAME mapping as the web; related groups are only filters. */
export function mobileLibraryPrimaryObjective(code: string): Exclude<MobileObjective, "todas"> | null {
  return PRESENTATION[code]?.primary ?? null;
}
