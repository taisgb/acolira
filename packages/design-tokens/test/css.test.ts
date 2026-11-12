import { describe, expect, it } from "vitest";
import { ACCENT_PALETTES, generateRootCss, webLegacy } from "../src";

const kebab = (s: string) => s.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
const parse = (css: string) => Object.fromEntries([...css.matchAll(/^\s+(--[a-z0-9-]+): ([^;]+);$/gm)].map(m => [m[1]!, m[2]!]));

describe("generateRootCss", () => {
  const css = generateRootCss({ includeLegacy: true, accent: ACCENT_PALETTES.SAGE });
  const vars = parse(css);

  it("é determinístico", () => {
    expect(generateRootCss({ includeLegacy: true, accent: ACCENT_PALETTES.SAGE })).toBe(css);
  });
  it("emite todas as variáveis legacy com o valor de webLegacy", () => {
    for (const [name, value] of Object.entries(webLegacy)) expect(vars[`--ds-legacy-${kebab(name)}`]).toBe(value);
  });
  it("emite os 5 tons de accent", () => {
    for (const [name, value] of Object.entries(ACCENT_PALETTES.SAGE)) expect(vars[`--ds-accent-${name}`]).toBe(value);
    expect(Object.keys(vars).filter(k => k.startsWith("--ds-accent-"))).toHaveLength(5);
  });
  it("só emite valores hex (#rgb ou #rrggbb)", () => {
    expect(Object.keys(vars).length).toBeGreaterThan(20);
    for (const [k, v] of Object.entries(vars)) expect(v, k).toMatch(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  });
  it("includeLegacy:false omite --ds-legacy-*", () => {
    expect(generateRootCss({ includeLegacy: false })).not.toContain("--ds-legacy-");
  });
});
