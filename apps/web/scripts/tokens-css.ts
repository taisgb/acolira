import { appearanceCss } from "@acolira/design-tokens";
import { generateRootCss } from "@acolira/design-tokens/adapters/css";
import { ACCENT_PALETTES } from "@acolira/design-tokens/themes";

export const TOKENS_CSS_HEADER =
  "/* ARQUIVO GERADO — não editar.\n" +
  " * Fonte: packages/design-tokens (generateRootCss). Regenerar com `pnpm --filter @acolira/web tokens`.\n" +
  " * Os valores de --ds-accent-* são o default sem tema da conta (SAGE = #365d4c, igual ao --primary padrão). */\n";

/** Conteúdo exato de src/styles/tokens.generated.css. */
export function buildTokensCss(): string {
  return TOKENS_CSS_HEADER + generateRootCss({ includeLegacy: true, accent: ACCENT_PALETTES.SAGE }) + appearanceCss();
}
