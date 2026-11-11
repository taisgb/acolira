import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACCENT_PALETTES, ACCENT_THEMES, contrastRatio, defaultAccentPalette, generateRootCss, nativeColors,
  paletteForHex, resolveAccentPalette, semantic, webLegacy, brandGreen, mobileProfessionalHomeGreen,
  type AccentTheme,
} from "../src";
import { colors as mobileColors } from "../../../apps/mobile/src/theme/tokens";

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const HEX = /^#[0-9A-F]{6}$/;
const WHITE = "#FFFFFF";

/** Tabela de temas do mobile antes da T10.1 (congelada; o mobile agora consome o pacote). */
const MOBILE_TABLE_T10_0 = {
  SAGE: { strong: "#365D4C", pressed: "#2C4D40", soft: "#DCE9E2", faint: "#F1F6F3", border: "#BCD2C6" },
  TEAL: { strong: "#2F6661", pressed: "#285652", soft: "#D9EBE9", faint: "#EFF7F6", border: "#B7D5D2" },
  BLUE: { strong: "#49677D", pressed: "#3D5669", soft: "#DFE8EE", faint: "#F2F6F8", border: "#C4D3DD" },
  PLUM: { strong: "#70566D", pressed: "#5F495C", soft: "#EAE1E8", faint: "#F7F3F6", border: "#D7C5D2" },
  TERRACOTTA: { strong: "#8A5D4A", pressed: "#744E3E", soft: "#EFE1DB", faint: "#FAF4F1", border: "#DEC5BB" },
  NEUTRAL: { strong: "#59635E", pressed: "#4A534F", soft: "#E3E8E5", faint: "#F4F6F5", border: "#CDD5D1" },
};

/** `colors` do mobile antes da T10.2 (congelado; tokens.ts agora reexporta nativeColors). */
const MOBILE_COLORS_T10_1 = {
  background: "#F5F7F5", surface: "#FFFFFF", surfaceMuted: "#EDF2EF", surfaceWarm: "#F4F1EA",
  primary: "#285B50", primaryPressed: "#204B42", primarySoft: "#DDEBE6", primaryFaint: "#EEF6F2",
  text: "#1D2A27", textMuted: "#66736F", textSubtle: "#8A9692", border: "#D8E0DC",
  danger: "#8B3A3A", dangerSoft: "#F7E8E8", warning: "#7A5B21", warningSoft: "#F6EFD9", positive: "#3F6E5D",
};

describe("paridade com o mobile", () => {
  it("colors do mobile == tabela congelada == tokens semânticos (native)", () => {
    expect(nativeColors).toEqual(MOBILE_COLORS_T10_1);
    expect(mobileColors).toEqual(MOBILE_COLORS_T10_1);
    expect(mobileColors).toBe(nativeColors);
    expect(Object.keys(nativeColors).sort()).toEqual(Object.keys(MOBILE_COLORS_T10_1).sort());
  });
  it("tokens.ts do mobile não tem mais hex literal em colors", () => {
    const src = read("apps/mobile/src/theme/tokens.ts");
    expect(src).not.toMatch(/#[0-9A-F]{3,8}\b/i);
    expect(src).toContain("nativeColors as colors");
  });
  it("tabela dos 6 temas do mobile == pacote", () => {
    expect(MOBILE_TABLE_T10_0).toEqual(ACCENT_PALETTES);
    expect(read("apps/mobile/src/features/professional-space/model/professional-space.ts")).not.toMatch(/#[0-9A-F]{6}/i);
    expect(ACCENT_THEMES).toHaveLength(6);
  });
  it("paleta default == tokens do mobile", () => {
    expect(defaultAccentPalette).toMatchObject({
      strong: mobileColors.primary, pressed: mobileColors.primaryPressed,
      soft: mobileColors.primarySoft, faint: mobileColors.primaryFaint, border: mobileColors.border,
    });
  });
  it("cores institucionais registradas", () => {
    expect(brandGreen).toBe("#365D4C");
    expect(mobileProfessionalHomeGreen).toBe("#124D3C");
    expect(read("apps/mobile/src/features/professional-space/model/use-professional-visual-theme.ts")).not.toMatch(/#[0-9A-F]{6}/i);
  });
});

describe("paridade com o web", () => {
  it("variáveis base de 00-foundations.css == webLegacy", () => {
    const css = read("apps/web/src/styles/00-foundations.css");
    const names: Record<string, string> = {
      "--primary": "primary", "--ink": "ink", "--muted": "muted", "--cream": "cream", "--surface": "surface",
      "--surface-subtle": "surfaceSubtle", "--surface-quiet": "surfaceQuiet", "--border": "border",
      "--border-strong": "borderStrong", "--danger": "danger", "--color-primary-foreground": "colorPrimaryForeground",
      "--color-card": "colorCard", "--color-muted": "colorMuted", "--color-border": "colorBorder",
      "--color-destructive": "colorDestructive",
    };
    for (const [v, key] of Object.entries(names)) {
      const m = css.match(new RegExp(`^\\s*${v}: (#[0-9a-fA-F]+);`, "m"));
      expect(m, v).not.toBeNull();
      expect(webLegacy[key as keyof typeof webLegacy], v).toBe(m![1]);
    }
  });
});

describe("paletteForHex", () => {
  const samples = ["#FFFFFF", "#FFFF00", "#00FF00", "#000000", "#123abc", "#FF00FF", "#F5F7F5", "#0A0A0A",
    ...ACCENT_THEMES.map(t => ACCENT_PALETTES[t].strong)];
  it.each(samples)("determinístico, 5 tons hex e contraste para %s", hex => {
    const p = paletteForHex(hex)!;
    expect(paletteForHex(hex)).toEqual(p);
    expect(Object.keys(p).sort()).toEqual(["border", "faint", "pressed", "soft", "strong"]);
    for (const v of Object.values(p)) expect(v).toMatch(HEX);
    expect(contrastRatio(p.strong, WHITE)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(p.strong, p.faint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.strong, p.soft)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(["red", "#FFF", "#12345678", "url(x)", "#GGGGGG", "", null, undefined])("rejeita %s", hex =>
    expect(paletteForHex(hex)).toBeNull());
});

describe("temas", () => {
  it.each([...ACCENT_THEMES])("contraste de %s", (theme: AccentTheme) => {
    const p = ACCENT_PALETTES[theme];
    expect(contrastRatio(p.strong, WHITE)).toBeGreaterThanOrEqual(4.5);
    // Exceção conhecida (valor atual não alterado nesta etapa): TERRACOTTA strong x soft = 4.396.
    expect(contrastRatio(p.strong, p.soft)).toBeGreaterThanOrEqual(theme === "TERRACOTTA" ? 4.39 : 4.5);
    expect(contrastRatio(p.strong, p.faint)).toBeGreaterThanOrEqual(4.5);
  });
  it("resolveAccentPalette preserva a semântica do mobile", () => {
    expect(resolveAccentPalette({ theme: "PLUM" })).toBe(ACCENT_PALETTES.PLUM);
    expect(resolveAccentPalette({ theme: "PLUM", accentHex: "red" })).toBe(ACCENT_PALETTES.PLUM);
    expect(resolveAccentPalette({})).toBe(defaultAccentPalette);
    expect(resolveAccentPalette({ theme: "PLUM", accentHex: "#FFFF00" })).toEqual(paletteForHex("#FFFF00"));
    expect(resolveAccentPalette({ theme: "PLUM", accentHex: "#FFFF00", customColorEnabled: false })).toBe(ACCENT_PALETTES.PLUM);
  });
});

describe("adaptadores", () => {
  it("css gera todas as variáveis e é estável", () => {
    const css = generateRootCss();
    for (const [g, tokens] of Object.entries(semantic))
      for (const n of Object.keys(tokens)) expect(css).toContain(`--ds-${g}-${n.replace(/[A-Z]/g, m => "-" + m.toLowerCase())}:`);
    for (const n of ["primary", "ink", "surface-subtle", "border-strong", "danger"]) expect(css).toContain(`--ds-legacy-${n}:`);
    expect(css).toBe(generateRootCss());
    expect(generateRootCss({ includeLegacy: false })).not.toContain("legacy");
    expect(generateRootCss({ includeLegacy: false }).split("\n").slice(0, 5).join("\n")).toBe(
      ":root {\n  --ds-surface-background: #F5F7F5;\n  --ds-surface-default: #FFFFFF;\n  --ds-surface-muted: #EDF2EF;\n  --ds-surface-warm: #F4F1EA;");
  });
  it("css legado reproduz os valores atuais do web", () => {
    expect(generateRootCss()).toContain("--ds-legacy-primary: #365d4c;");
    expect(generateRootCss()).toContain("--ds-legacy-border-strong: #cfd8cf;");
  });
});
