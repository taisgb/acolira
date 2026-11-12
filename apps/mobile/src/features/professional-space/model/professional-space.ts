import { defaultAccentPalette, resolveAccentPalette } from "@acolira/design-tokens";
import type { AccentTheme } from "@/lib/types";

export type SpacePalette = {
  strong: string;
  pressed: string;
  soft: string;
  faint: string;
  border: string;
};

export const defaultSpacePalette: SpacePalette = defaultAccentPalette;

export function paletteForTheme(theme?: AccentTheme | null, accentHex?: string | null): SpacePalette {
  return resolveAccentPalette({ theme, accentHex });
}
