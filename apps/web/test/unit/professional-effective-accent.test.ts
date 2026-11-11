import { describe, expect, it } from "vitest";
import { ACCENT_PALETTES, ACCENT_THEMES, paletteForHex } from "@acolira/design-tokens";
import { accentStyleVars, professionalEffectiveAccent } from "../../src/features/professional-space/model/professional-space";
import type { AccentTheme } from "../../src/lib/types";

const space = (over: Record<string, unknown> = {}) => ({
  enabled: true, active: true, accentTheme: "SAGE" as AccentTheme, accentHex: null as string | null, customColorEnabled: false, ...over,
});

describe("professionalEffectiveAccent", () => {
  it.each([...ACCENT_THEMES])("enabled+active com tema %s usa a cor forte do tema", (theme) => {
    const r = professionalEffectiveAccent(space({ accentTheme: theme }));
    expect(r.personalized).toBe(true);
    expect(r.vars).toEqual(accentStyleVars(theme));
    expect((r.vars as Record<string, string>)["--primary"]).toBe(ACCENT_PALETTES[theme].strong.toLowerCase());
  });
  it("hex com customColorEnabled usa a paleta do hex", () => {
    const r = professionalEffectiveAccent(space({ accentTheme: "PLUM", accentHex: "#123abc", customColorEnabled: true }));
    const p = paletteForHex("#123abc")!;
    const v = r.vars as Record<string, string>;
    expect(r.personalized).toBe(true);
    expect(v["--primary"]).toBe(p.strong);
    expect(v["--ds-accent-pressed"]).toBe(p.pressed);
  });
  it("hex sem customColorEnabled é ignorado e usa o tema", () => {
    for (const flag of [false, undefined]) {
      const r = professionalEffectiveAccent(space({ accentTheme: "BLUE", accentHex: "#123abc", customColorEnabled: flag }));
      expect(r.vars).toEqual(accentStyleVars("BLUE"));
    }
  });
  it("inativo, desabilitado, nulo, carregando ou erro: institucional", () => {
    for (const s of [space({ active: false }), space({ enabled: false }), space({ enabled: false, active: false }), null, undefined]) {
      expect(professionalEffectiveAccent(s)).toEqual({ personalized: false, vars: undefined });
    }
  });
  it("accentStyleVars mantém o comportamento sem o parâmetro opcional", () => {
    expect((accentStyleVars("SAGE", "#123abc") as Record<string, string>)["--primary"]).toBe(paletteForHex("#123abc")!.strong);
    expect((accentStyleVars("SAGE", "#123abc", false) as Record<string, string>)["--primary"]).toBe("#365d4c");
  });
});
