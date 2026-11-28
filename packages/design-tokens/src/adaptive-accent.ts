import { paletteForHex } from "./accent";
import { contrastRatio } from "./contrast";
import { defaultAccentPalette, type AccentPalette } from "./themes";

const VALID_HEX = /^#[0-9a-f]{6}$/i;

/** Melhor contraste dentre preto e branco para uma cor opaca #RRGGBB. */
export function readableOn(hex: string): "#000000" | "#FFFFFF" {
  return contrastRatio(hex, "#000000") >= contrastRatio(hex, "#FFFFFF")
    ? "#000000"
    : "#FFFFFF";
}

/** Preserva a identidade visual e mantém a paleta legada de ações separada. */
export function adaptiveAccent(
  hex: string | null | undefined,
  fallback: AccentPalette = defaultAccentPalette,
) {
  const brand = typeof hex === "string" && VALID_HEX.test(hex) ? hex.toUpperCase() : fallback.strong;
  const actionPalette = typeof hex === "string" && VALID_HEX.test(hex)
    ? paletteForHex(hex) ?? fallback
    : fallback;
  return {
    brand,
    onBrand: readableOn(brand),
    action: actionPalette.strong,
    onAction: readableOn(actionPalette.strong),
    pressed: actionPalette.pressed,
    soft: actionPalette.soft,
    faint: actionPalette.faint,
    border: actionPalette.border,
  };
}
