/** Valores brutos já existentes no código. Nenhum valor novo foi criado nesta camada. */

/** Cor institucional oficial: verde do logotipo (assets/brand/README.md). Decisão de 11/11/2026. */
export const brandGreen = "#365D4C";
/** Ponto de destaque do logotipo (assets/brand/README.md). */
export const brandDot = "#D7A16C";

/** Direção Vínculo (assets/brand/vinculo/GUIA-DE-USO.md): verde noite = fundo escuro/texto; papel = fundo claro. */
export const brandNight = "#1E2B25";
export const brandPaper = "#F3F1EC";

export const white = "#FFFFFF";

/** Base neutra/verde do mobile (apps/mobile/src/theme/tokens.ts). */
export const base = {
  mist: "#F5F7F5",
  sage50: "#EDF2EF",
  sand: "#F4F1EA",
  ink: "#1D2A27",
  slate: "#66736F",
  slateLight: "#8A9692",
  line: "#D8E0DC",
  wine: "#8B3A3A",
  winePale: "#F7E8E8",
  amber: "#7A5B21",
  amberPale: "#F6EFD9",
  moss: "#3F6E5D",
} as const;

/** Paleta do tema SAGE = fallback institucional único (ACCENT_PALETTES.SAGE e tokens de ação). */
export const sagePalette = {
  strong: brandGreen,
  pressed: "#2C4D40",
  soft: "#DCE9E2",
  faint: "#F1F6F3",
  border: "#BCD2C6",
} as const;
