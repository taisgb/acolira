import { semantic, webLegacy } from "../semantic";
import type { AccentPalette } from "../themes";

const kebab = (s: string) => s.replace(/[A-Z]/g, m => "-" + m.toLowerCase());

/** Variáveis canônicas: --ds-<grupo>-<nome>. */
export function semanticCssVariables(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [group, tokens] of Object.entries(semantic))
    for (const [name, value] of Object.entries(tokens)) out[`--ds-${group}-${kebab(name)}`] = value;
  return out;
}

/** TEMPORÁRIO: valores atuais do web, em --ds-legacy-<nome-da-variável-existente>. */
export function webLegacyCssVariables(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(webLegacy)) out[`--ds-legacy-${kebab(name)}`] = value;
  return out;
}

export function accentCssVariables(palette: AccentPalette): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(palette)) out[`--ds-accent-${name}`] = value;
  return out;
}

/** Texto de um bloco :root com as variáveis, em ordem estável. */
export function rootBlock(vars: Record<string, string>): string {
  return `:root {\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}\n`;
}

export function generateRootCss(options: { includeLegacy?: boolean; accent?: AccentPalette } = {}): string {
  const { includeLegacy = true, accent } = options;
  return rootBlock({
    ...semanticCssVariables(),
    ...(includeLegacy ? webLegacyCssVariables() : {}),
    ...(accent ? accentCssVariables(accent) : {}),
  });
}
