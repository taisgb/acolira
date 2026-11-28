import type { CSSProperties } from "react";
import { ACCENT_PALETTES, adaptiveAccent, defaultAccentPalette, paletteForHex, resolveAccentPalette } from "@acolira/design-tokens";
import type { AccentTheme, ProfessionalSpace } from "@/lib/types";

/** Paleta do tema; tema ausente ou desconhecido usa a paleta padrão do pacote (SAGE). */
function themePalette(theme: AccentTheme | null | undefined) {
  return (theme && Object.prototype.hasOwnProperty.call(ACCENT_PALETTES, theme) ? ACCENT_PALETTES[theme] : undefined) ?? defaultAccentPalette;
}

export function accentForTheme(theme: AccentTheme | null | undefined, accentHex?: string | null) {
  return paletteForHex(accentHex)?.strong ?? themePalette(theme).strong.toLowerCase();
}

/**
 * Variáveis CSS do tema da conta: `--primary` (legado, inalterado) + 5 tons aditivos `--ds-accent-*`.
 * `customColorEnabled === false` ignora o HEX (omitido = autorizado, como nos chamadores públicos).
 */
export function accentStyleVars(theme: AccentTheme | null | undefined, accentHex?: string | null, customColorEnabled?: boolean) {
  const palette = resolveAccentPalette({ theme: theme && Object.prototype.hasOwnProperty.call(ACCENT_PALETTES, theme) ? theme : undefined, accentHex, customColorEnabled });
  const hexPalette = customColorEnabled === false ? null : paletteForHex(accentHex);
  const identity = adaptiveAccent(customColorEnabled === false ? null : accentHex, themePalette(theme));
  return {
    "--ds-brand": identity.brand,
    "--ds-on-brand": identity.onBrand,
    "--primary": hexPalette ? hexPalette.strong : themePalette(theme).strong.toLowerCase(),
    "--ds-accent-strong": palette.strong,
    "--ds-accent-pressed": palette.pressed,
    "--ds-accent-soft": palette.soft,
    "--ds-accent-faint": palette.faint,
    "--ds-accent-border": palette.border,
  };
}

/**
 * Tema efetivo do painel da psicóloga (mesma regra do mobile): personalizado ⇔ `enabled && active`;
 * HEX só com `customColorEnabled`. Caso contrário, institucional (sem variáveis inline).
 */
export function professionalEffectiveAccent(
  space: Pick<ProfessionalSpace, "enabled" | "active" | "accentTheme" | "accentHex" | "customColorEnabled"> | null | undefined,
): { personalized: boolean; vars: CSSProperties | undefined } {
  if (!space || !space.enabled || !space.active) return { personalized: false, vars: undefined };
  return {
    personalized: true,
    vars: accentStyleVars(space.accentTheme, space.accentHex, space.customColorEnabled === true) as CSSProperties,
  };
}

export function professionalSlugFromHostname(hostname: string, baseDomain = "acolira.com.br") {
  const host = hostname.toLowerCase().replace(/\.$/, "").replace(/:\d+$/, "");
  const base = baseDomain.toLowerCase().replace(/^\.+|\.+$/g, "");
  if (!base || !host.endsWith(`.${base}`)) return null;
  const slug = host.slice(0, -(base.length + 1));
  if (!/^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return null;
  if (["www", "app", "api", "admin", "mail", "email", "help", "ajuda", "suporte", "support", "status", "blog", "beta", "dev", "staging", "test", "teste", "login", "signup", "cadastro", "auth", "account", "conta", "billing", "pagamento", "payments", "privacy", "privacidade", "terms", "termos", "acolira", "cdn", "static", "assets", "localhost"].includes(slug)) return null;
  return slug;
}

export function patientProfessionalSpaceContext(hostname: string | null | undefined, baseDomain = "acolira.com.br") {
  const slug = hostname ? professionalSlugFromHostname(hostname, baseDomain) : null;
  return slug
    ? { slug, dataPath: `/patient/professional-spaces/${slug}`, logoPath: `/public/professional-spaces/${slug}/logo` }
    : { slug: null, dataPath: "/patient/professional-space", logoPath: "/patient/professional-space/logo" };
}
