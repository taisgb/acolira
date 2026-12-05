import { base, brandDot, brandGreen, brandNight, brandPaper, sagePalette, white } from "./primitives";

/** Tokens semânticos canônicos = valores atuais do mobile (colors em apps/mobile/src/theme/tokens.ts). */
export const semantic = {
  surface: {
    background: base.mist,
    default: white,
    muted: base.sage50,
    warm: base.sand,
  },
  text: {
    default: base.ink,
    muted: base.slate,
    subtle: base.slateLight,
    /** Texto/ícone sobre cor de ação (botão primário, tema forte). */
    onAction: white,
  },
  border: {
    default: base.line,
  },
  action: {
    primary: sagePalette.strong,
    primaryPressed: sagePalette.pressed,
    primarySoft: sagePalette.soft,
    primaryFaint: sagePalette.faint,
  },
  /** Identidade Vínculo. Fixas: nunca mudam com o tema da psicóloga. */
  brand: {
    green: brandGreen,
    night: brandNight,
    paper: brandPaper,
    amber: brandDot,
  },
  feedback: {
    danger: base.wine,
    dangerSoft: base.winePale,
    warning: base.amber,
    warningSoft: base.amberPale,
    positive: base.moss,
  },
} as const;

export type SemanticTokens = typeof semantic;

/**
 * TEMPORÁRIO: valores atuais do web (apps/web/src/styles/00-foundations.css), chaveados pelo
 * nome da variável CSS existente. Existe só para o web preservar a aparência até a migração.
 * Remover quando o web adotar os tokens canônicos.
 */
export const webLegacy = {
  primary: "#365d4c",
  ink: "#26382f",
  muted: "#65736c",
  cream: "#f7f8f5",
  surface: "#ffffff",
  surfaceSubtle: "#f3f6f1",
  surfaceQuiet: "#fafbf8",
  border: "#dfe5de",
  borderStrong: "#cfd8cf",
  danger: "#a33f3b",
  colorPrimaryForeground: "#fff",
  colorCard: "#fff",
  colorMuted: "#f0f3ee",
  colorBorder: "#dfe5de",
  colorDestructive: "#a33f3b",
} as const;

export type WebLegacyTokens = typeof webLegacy;
