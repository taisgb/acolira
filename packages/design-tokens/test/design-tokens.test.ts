import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACCENT_PALETTES, ACCENT_THEMES, contrastRatio, defaultAccentPalette, generateRootCss, nativeColors,
  paletteForHex, resolveAccentPalette, semantic, webLegacy, brandGreen,
  type AccentTheme,
} from "../src";
import { colors as mobileColors } from "../../../apps/mobile/src/theme/tokens";

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const HEX = /^#[0-9A-F]{6}$/;
const WHITE = "#FFFFFF";

/**
 * Tabela de temas do mobile (congelada; o mobile consome o pacote).
 * Decisão de 11/11/2026: TERRACOTTA.soft clareado de #EFE1DB para #F1E5DF (contraste strong/soft >= 4,5).
 */
const MOBILE_TABLE_T10_0 = {
  SAGE: { strong: "#365D4C", pressed: "#2C4D40", soft: "#DCE9E2", faint: "#F1F6F3", border: "#BCD2C6" },
  TEAL: { strong: "#2F6661", pressed: "#285652", soft: "#D9EBE9", faint: "#EFF7F6", border: "#B7D5D2" },
  BLUE: { strong: "#49677D", pressed: "#3D5669", soft: "#DFE8EE", faint: "#F2F6F8", border: "#C4D3DD" },
  PLUM: { strong: "#70566D", pressed: "#5F495C", soft: "#EAE1E8", faint: "#F7F3F6", border: "#D7C5D2" },
  TERRACOTTA: { strong: "#8A5D4A", pressed: "#744E3E", soft: "#F1E5DF", faint: "#FAF4F1", border: "#DEC5BB" },
  NEUTRAL: { strong: "#59635E", pressed: "#4A534F", soft: "#E3E8E5", faint: "#F4F6F5", border: "#CDD5D1" },
};

/**
 * `colors` do mobile (congelado; tokens.ts reexporta nativeColors).
 * Decisão de 11/11/2026: institucional #365D4C (primary/pressed/soft/faint = tons do tema SAGE) + textOnAction.
 */
const MOBILE_COLORS_T10_1 = {
  background: "#F5F7F5", surface: "#FFFFFF", surfaceMuted: "#EDF2EF", surfaceWarm: "#F4F1EA",
  primary: "#365D4C", primaryPressed: "#2C4D40", primarySoft: "#DCE9E2", primaryFaint: "#F1F6F3",
  text: "#1D2A27", textMuted: "#66736F", textSubtle: "#8A9692", textOnAction: "#FFFFFF", border: "#D8E0DC",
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
  it("paleta default == tokens de ação do mobile (border = tom do SAGE; border.default do mobile não muda)", () => {
    expect(defaultAccentPalette.border).toBe("#BCD2C6");
    expect(mobileColors.border).toBe("#D8E0DC");
    expect(defaultAccentPalette).toMatchObject({
      strong: mobileColors.primary, pressed: mobileColors.primaryPressed,
      soft: mobileColors.primarySoft, faint: mobileColors.primaryFaint,
    });
  });
  it("cores institucionais registradas", () => {
    expect(brandGreen).toBe("#365D4C");
    expect(defaultAccentPalette).toBe(ACCENT_PALETTES.SAGE);
    expect(defaultAccentPalette.strong).toBe(brandGreen);
    expect(read("apps/mobile/src/features/professional-space/model/use-professional-visual-theme.ts")).not.toMatch(/#[0-9A-F]{6}/i);
  });
});

describe("paridade com o web", () => {
  it("variáveis base de 00-foundations.css == webLegacy (via --ds-legacy-*, valores originais congelados)", () => {
    const css = read("apps/web/src/styles/00-foundations.css");
    // Valores originais (literais de 00-foundations.css antes da T10.3).
    const frozen: Record<string, [string, string]> = {
      "--primary": ["primary", "#365d4c"], "--ink": ["ink", "#26382f"], "--muted": ["muted", "#65736c"],
      "--cream": ["cream", "#f7f8f5"], "--surface": ["surface", "#ffffff"],
      "--surface-subtle": ["surfaceSubtle", "#f3f6f1"], "--surface-quiet": ["surfaceQuiet", "#fafbf8"],
      "--border": ["border", "#dfe5de"], "--border-strong": ["borderStrong", "#cfd8cf"], "--danger": ["danger", "#a33f3b"],
      "--color-primary-foreground": ["colorPrimaryForeground", "#fff"], "--color-card": ["colorCard", "#fff"],
      "--color-muted": ["colorMuted", "#f0f3ee"], "--color-border": ["colorBorder", "#dfe5de"],
      "--color-destructive": ["colorDestructive", "#a33f3b"],
    };
    for (const [v, [key, literal]] of Object.entries(frozen)) {
      const m = css.match(new RegExp(`^\\s*${v}: (?:(#[0-9a-fA-F]+)|var\\(--ds-legacy-([a-z-]+)\\));`, "m"));
      expect(m, v).not.toBeNull();
      expect(webLegacy[key as keyof typeof webLegacy], v).toBe(literal);
      if (m![2]) expect(m![2], v).toBe(key.replace(/[A-Z]/g, c => "-" + c.toLowerCase()));
      else expect(m![1], v).toBe(literal);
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
    expect(contrastRatio(p.strong, p.soft)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.strong, p.faint)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([...ACCENT_THEMES])("text.onAction sobre a cor forte de %s >= 4,5", (theme: AccentTheme) => {
    expect(contrastRatio(semantic.text.onAction, ACCENT_PALETTES[theme].strong)).toBeGreaterThanOrEqual(4.5);
  });
  it("text.onAction é branco e tem contraste sobre action.primary", () => {
    expect(semantic.text.onAction).toBe("#FFFFFF");
    expect(contrastRatio(semantic.text.onAction, semantic.action.primary)).toBeGreaterThanOrEqual(4.5);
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

describe("cores institucionais antigas removidas do pacote", () => {
  it("nenhum arquivo do pacote contém os verdes antigos (decisão de 11/11/2026)", () => {
    const root = new URL("../", import.meta.url);
    const files = ["src", "src/adapters"].flatMap(d =>
      readdirSync(new URL(`${d}/`, root)).filter(f => f.endsWith(".ts")).map(f => `${d}/${f}`));
    expect(files.length).toBeGreaterThan(5);
    const old = ["124D3C", "285B50", "204B42", "DDEBE6", "EEF6F2"].map(h => new RegExp(h, "i"));
    for (const f of files) for (const re of old) expect(readFileSync(new URL(f, root), "utf8"), f).not.toMatch(re);
  });
});
