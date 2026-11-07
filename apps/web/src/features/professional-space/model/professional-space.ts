import { paletteForHex } from "../../../../../../packages/design-tokens/space-palette";
import type { AccentTheme } from "@/lib/types";

const accents: Record<AccentTheme, string> = {
  SAGE: "#365d4c",
  TEAL: "#2f6661",
  BLUE: "#49677d",
  PLUM: "#70566d",
  TERRACOTTA: "#8a5d4a",
  NEUTRAL: "#59635e",
};

export function accentForTheme(theme: AccentTheme, accentHex?: string | null) {
  return paletteForHex(accentHex)?.strong ?? accents[theme];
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
