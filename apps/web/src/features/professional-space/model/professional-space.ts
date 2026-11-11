import { ACCENT_PALETTES, paletteForHex } from "@acolira/design-tokens";
import type { AccentTheme } from "@/lib/types";

export function accentForTheme(theme: AccentTheme, accentHex?: string | null) {
  return paletteForHex(accentHex)?.strong ?? ACCENT_PALETTES[theme].strong.toLowerCase();
}

/** Variáveis CSS do tema da conta: `--primary` (legado, inalterado) + 5 tons aditivos `--ds-accent-*`. */
export function accentStyleVars(theme: AccentTheme, accentHex?: string | null) {
  const palette = paletteForHex(accentHex) ?? ACCENT_PALETTES[theme];
  return {
    "--primary": accentForTheme(theme, accentHex),
    "--ds-accent-strong": palette.strong,
    "--ds-accent-pressed": palette.pressed,
    "--ds-accent-soft": palette.soft,
    "--ds-accent-faint": palette.faint,
    "--ds-accent-border": palette.border,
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
