import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCENT_PALETTES, ACCENT_THEMES, paletteForHex, readableOn } from "@acolira/design-tokens";
import { accentForTheme, accentStyleVars } from "../../src/features/professional-space/model/professional-space";
import { buildTokensCss } from "../../scripts/tokens-css";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const generated = read("src/styles/tokens.generated.css");
const vars = Object.fromEntries([...generated.split(':root[data-appearance="dark"]')[0]!.matchAll(/^\s+(--[a-z0-9-]+): ([^;]+);$/gm)].map(m => [m[1]!, m[2]!]));

describe("tokens.generated.css", () => {
  it("não diverge do gerador (rode `pnpm --filter @acolira/web tokens`)", () => {
    expect(generated.replace(/\r\n/g, "\n")).toBe(buildTokensCss());
    expect(generated).toContain("ARQUIVO GERADO");
  });
  it("é importado antes de 00-foundations.css", () => {
    const g = read("src/app/globals.css");
    expect(g.indexOf("tokens.generated.css")).toBeGreaterThan(g.indexOf('@import "tailwindcss"'));
    expect(g.indexOf("tokens.generated.css")).toBeLessThan(g.indexOf("00-foundations.css"));
  });
  it("defaults de accent == SAGE == --primary padrão do web", () => {
    expect(vars["--ds-accent-strong"]).toBe("#365D4C");
    expect(vars["--ds-legacy-primary"]?.toLowerCase()).toBe(vars["--ds-accent-strong"]?.toLowerCase());
  });
});

describe("00-foundations.css referencia --ds-legacy-*", () => {
  // Valores da direção Vínculo.
  const original: Record<string, string> = {
    "--primary": "#365d4c", "--ink": "#16201b", "--muted": "#5b6660", "--cream": "#f3f1ec", "--surface": "#fbfaf7",
    "--surface-subtle": "#ece9e1", "--surface-quiet": "#f7f5f0", "--border": "#dad6cc", "--border-strong": "#c4bfb3",
    "--danger": "#a33f3b", "--color-primary-foreground": "#fff", "--color-card": "#fbfaf7", "--color-muted": "#ece9e1",
    "--color-border": "#dad6cc", "--color-destructive": "#a33f3b",
  };
  const css = read("src/styles/00-foundations.css");
  it("toda var(--ds-legacy-x) existe no gerado", () => {
    const refs = [...css.matchAll(/var\((--ds-legacy-[a-z-]+)\)/g)].map(m => m[1]!);
    expect(refs).toHaveLength(Object.keys(original).length);
    for (const r of refs) expect(vars[r], r).toBeDefined();
  });
  it.each(Object.entries(original))("%s resolve para o literal original", (name, literal) => {
    const m = css.match(new RegExp(`^\\s*${name}: var\\((--ds-legacy-[a-z-]+)\\);`, "m"));
    expect(m, name).not.toBeNull();
    expect(vars[m![1]!], name).toBe(literal);
  });
});

describe("accentStyleVars", () => {
  const hexes = [undefined, null, "#123abc", "#FF00FF", "invalido"];
  for (const theme of ACCENT_THEMES) for (const hex of hexes) {
    it(`${theme} / ${String(hex)}`, () => {
      const v = accentStyleVars(theme, hex);
      const p = paletteForHex(hex) ?? ACCENT_PALETTES[theme];
      expect(v["--primary"]).toBe(accentForTheme(theme, hex));
      expect([v["--ds-accent-strong"], v["--ds-accent-pressed"], v["--ds-accent-soft"], v["--ds-accent-faint"], v["--ds-accent-border"]])
        .toEqual([p.strong, p.pressed, p.soft, p.faint, p.border]);
      expect(Object.keys(v).sort()).toEqual(["--primary", "--ds-accent-strong", "--ds-accent-pressed", "--ds-accent-soft", "--ds-accent-faint", "--ds-accent-border", "--ds-brand", "--ds-on-brand"].sort());
      expect(v["--ds-brand"]).toBe(hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : ACCENT_PALETTES[theme].strong);
      expect(v["--ds-on-brand"]).toBe(readableOn(v["--ds-brand"]));
    });
  }
  it("--primary mantém caixa atual (tema em minúsculas, hex em maiúsculas)", () => {
    expect(accentStyleVars("SAGE")["--primary"]).toBe("#365d4c");
    expect(accentStyleVars("SAGE", "#123abc")["--primary"]).toMatch(/^#[0-9A-F]{6}$/);
  });
});
