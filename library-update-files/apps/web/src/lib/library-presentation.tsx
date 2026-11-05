import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight, BookOpen, BookmarkCheck, Brain, Cloud, Compass,
  Columns2, Eye, Focus, Footprints, Hand, HeartHandshake, Layers3,
  ListChecks, Lungs, MessagesSquare, PauseCircle, PersonStanding,
  Route, Scan, ScanEye,
} from "lucide-react";

// The stable catalog codes are used only as internal keys. Never show them in the UI.
export const LIBRARY_OBJECTIVES = [
  { id: "regulacao", label: "Regular emoções", longLabel: "Regulação emocional e presença" },
  { id: "autoconhecimento", label: "Autoconhecimento", longLabel: "Autoconhecimento e emoções" },
  { id: "pensamentos", label: "Pensamentos", longLabel: "Pensamentos e perspectivas" },
  { id: "decisoes", label: "Decisões e ações", longLabel: "Decisões e mudanças" },
  { id: "relacionamentos", label: "Relacionamentos", longLabel: "Comunicação e relacionamentos" },
  { id: "autocuidado", label: "Autocuidado", longLabel: "Autocuidado e recursos internos" },
] as const;
export type LibraryObjectiveId = (typeof LIBRARY_OBJECTIVES)[number]["id"];
export type LibraryFilter = "todas" | LibraryObjectiveId;
type CatalogIcon = LucideIcon;

// A tool can have related objectives, but always has a single primary objective.
// Clinical workflows/descriptions continue to come from the published catalog.
const TOOL_PRESENTATION: Record<string, { icon: CatalogIcon; primary: LibraryObjectiveId; related: LibraryObjectiveId[] }> = {
  "SG-001": { icon: Lungs, primary: "regulacao", related: ["autocuidado"] },
  "SG-002": { icon: ScanEye, primary: "regulacao", related: [] },
  "SG-003": { icon: Focus, primary: "regulacao", related: ["autoconhecimento"] },
  "SG-004": { icon: Scan, primary: "regulacao", related: ["autoconhecimento"] },
  "SG-005": { icon: PauseCircle, primary: "regulacao", related: ["autocuidado"] },
  "TCC-001": { icon: Brain, primary: "pensamentos", related: ["autoconhecimento"] },
  "TCC-002": { icon: Footprints, primary: "decisoes", related: [] },
  "TCC-003": { icon: ListChecks, primary: "decisoes", related: [] },
  "ACT-001": { icon: Cloud, primary: "pensamentos", related: ["regulacao"] },
  "ACT-002": { icon: Compass, primary: "decisoes", related: ["autoconhecimento"] },
  "ACT-003": { icon: Route, primary: "decisoes", related: ["autoconhecimento"] },
  "DBT-001": { icon: Hand, primary: "regulacao", related: ["decisoes"] },
  "DBT-002": { icon: ArrowLeftRight, primary: "decisoes", related: ["regulacao"] },
  "DBT-003": { icon: MessagesSquare, primary: "relacionamentos", related: [] },
  "GES-001": { icon: Eye, primary: "autoconhecimento", related: ["regulacao"] },
  "GES-002": { icon: PersonStanding, primary: "autoconhecimento", related: ["regulacao"] },
  "GES-003": { icon: Columns2, primary: "autoconhecimento", related: ["pensamentos"] },
  "TE-001": { icon: Layers3, primary: "autoconhecimento", related: [] },
  "TE-002": { icon: HeartHandshake, primary: "autoconhecimento", related: ["autocuidado", "relacionamentos"] },
  "TE-003": { icon: BookmarkCheck, primary: "autocuidado", related: ["regulacao"] },
};

export function libraryPresentation(code: string) {
  return TOOL_PRESENTATION[code] ?? { icon: BookOpen, primary: null, related: [] };
}

export function libraryObjectiveLabel(id: LibraryObjectiveId | null) {
  return LIBRARY_OBJECTIVES.find((objective) => objective.id === id)?.longLabel ?? "Ferramenta terapêutica";
}

export function toolMatchesObjective(code: string, objective: LibraryFilter) {
  if (objective === "todas") return true;
  const presentation = TOOL_PRESENTATION[code];
  return presentation ? presentation.primary === objective || presentation.related.includes(objective) : false;
}

export function librarySearchText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}
