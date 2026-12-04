import { base, brandDeep, brandDot, brandGreen, brandPaper, sagePalette, white } from "./primitives";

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
  /** Identidade Vínculo. Fixas: não mudam com o tema da psicóloga. */
  brand: {
    green: brandGreen,
    deep: brandDeep,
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
/** Direção Vínculo: papel, tinta e linhas quentes (Design System 2.0). Nome mantido por compatibilidade. */
export const webLegacy = {
  primary: "#365d4c",
  ink: "#16201b",
  muted: "#5b6660",
  cream: "#f3f1ec",
  surface: "#fbfaf7",
  surfaceSubtle: "#ece9e1",
  surfaceQuiet: "#f7f5f0",
  border: "#dad6cc",
  borderStrong: "#c4bfb3",
  danger: "#a33f3b",
  colorPrimaryForeground: "#fff",
  colorCard: "#fbfaf7",
  colorMuted: "#ece9e1",
  colorBorder: "#dad6cc",
  colorDestructive: "#a33f3b",
} as const;

export type WebLegacyTokens = typeof webLegacy;
