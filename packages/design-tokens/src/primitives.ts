/** Valores brutos já existentes no código. Nenhum valor novo foi criado nesta camada. */

/** Verde oficial do logotipo (assets/brand/README.md). */
export const brandGreen = "#365D4C";
/** Ponto de destaque do logotipo (assets/brand/README.md). */
export const brandDot = "#D7A16C";

/**
 * Verde e fundo suave usados na Home da psicóloga no mobile quando não há espaço personalizado.
 * Em uso no mobile; não confirmada nos assets oficiais. Não substitui brandGreen.
 */
export const mobileProfessionalHomeGreen = "#124D3C";
export const mobileProfessionalHomeGreenSoft = "#E5F0E8";

export const white = "#FFFFFF";

/** Base neutra/verde do mobile (apps/mobile/src/theme/tokens.ts). */
export const base = {
  mist: "#F5F7F5",
  sage50: "#EDF2EF",
  sand: "#F4F1EA",
  forest: "#285B50",
  forestPressed: "#204B42",
  forestSoft: "#DDEBE6",
  forestFaint: "#EEF6F2",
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
