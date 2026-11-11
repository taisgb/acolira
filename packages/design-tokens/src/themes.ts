import { semantic } from "./semantic";

export const ACCENT_THEMES = ["SAGE", "TEAL", "BLUE", "PLUM", "TERRACOTTA", "NEUTRAL"] as const;
export type AccentTheme = (typeof ACCENT_THEMES)[number];

export type AccentPalette = {
  strong: string;
  pressed: string;
  soft: string;
  faint: string;
  border: string;
};

/** Tabela canônica = apps/mobile/.../professional-space.ts (cores fortes idênticas às do web). */
export const ACCENT_PALETTES: Readonly<Record<AccentTheme, AccentPalette>> = {
  SAGE: { strong: "#365D4C", pressed: "#2C4D40", soft: "#DCE9E2", faint: "#F1F6F3", border: "#BCD2C6" },
  TEAL: { strong: "#2F6661", pressed: "#285652", soft: "#D9EBE9", faint: "#EFF7F6", border: "#B7D5D2" },
  BLUE: { strong: "#49677D", pressed: "#3D5669", soft: "#DFE8EE", faint: "#F2F6F8", border: "#C4D3DD" },
  PLUM: { strong: "#70566D", pressed: "#5F495C", soft: "#EAE1E8", faint: "#F7F3F6", border: "#D7C5D2" },
  TERRACOTTA: { strong: "#8A5D4A", pressed: "#744E3E", soft: "#EFE1DB", faint: "#FAF4F1", border: "#DEC5BB" },
  NEUTRAL: { strong: "#59635E", pressed: "#4A534F", soft: "#E3E8E5", faint: "#F4F6F5", border: "#CDD5D1" },
};

/** Paleta padrão (sem tema): tokens de ação do mobile + borda neutra. */
export const defaultAccentPalette: AccentPalette = {
  strong: semantic.action.primary,
  pressed: semantic.action.primaryPressed,
  soft: semantic.action.primarySoft,
  faint: semantic.action.primaryFaint,
  border: semantic.border.default,
};
