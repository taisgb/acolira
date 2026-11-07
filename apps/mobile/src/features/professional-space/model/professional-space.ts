import { paletteForHex } from "../../../../../../packages/design-tokens/space-palette";
import type { AccentTheme } from "@/lib/types";
import { colors } from "@/theme/tokens";

export type SpacePalette = {
  strong: string;
  pressed: string;
  soft: string;
  faint: string;
  border: string;
};

const palettes: Record<AccentTheme, SpacePalette> = {
  SAGE: { strong: "#365D4C", pressed: "#2C4D40", soft: "#DCE9E2", faint: "#F1F6F3", border: "#BCD2C6" },
  TEAL: { strong: "#2F6661", pressed: "#285652", soft: "#D9EBE9", faint: "#EFF7F6", border: "#B7D5D2" },
  BLUE: { strong: "#49677D", pressed: "#3D5669", soft: "#DFE8EE", faint: "#F2F6F8", border: "#C4D3DD" },
  PLUM: { strong: "#70566D", pressed: "#5F495C", soft: "#EAE1E8", faint: "#F7F3F6", border: "#D7C5D2" },
  TERRACOTTA: { strong: "#8A5D4A", pressed: "#744E3E", soft: "#EFE1DB", faint: "#FAF4F1", border: "#DEC5BB" },
  NEUTRAL: { strong: "#59635E", pressed: "#4A534F", soft: "#E3E8E5", faint: "#F4F6F5", border: "#CDD5D1" },
};



export const defaultSpacePalette: SpacePalette = {
  strong: colors.primary,
  pressed: colors.primaryPressed,
  soft: colors.primarySoft,
  faint: colors.primaryFaint,
  border: colors.border,
};

export function paletteForTheme(theme?: AccentTheme | null, accentHex?: string | null): SpacePalette {
  return paletteForHex(accentHex) ?? (theme ? palettes[theme] : defaultSpacePalette);
}
