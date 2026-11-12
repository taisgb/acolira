import { describe, expect, it } from "vitest";
import { ACCENT_PALETTES, defaultAccentPalette } from "@acolira/design-tokens";
import { accentForTheme, accentStyleVars } from "../../src/features/professional-space/model/professional-space";

const sage = defaultAccentPalette.strong.toLowerCase();

describe("tema de destaque ausente ou desconhecido", () => {
  it.each([undefined, null, "INEXISTENTE", "", "toString", "__proto__"])("accentForTheme(%s) usa a paleta padrão", (theme) => {
    expect(accentForTheme(theme as never)).toBe(sage);
  });
  it.each([undefined, null, "INEXISTENTE", "constructor"])("accentStyleVars(%s) usa a paleta padrão", (theme) => {
    const vars = accentStyleVars(theme as never);
    expect(vars["--primary"]).toBe(sage);
    expect(vars["--ds-accent-strong"]).toBe(defaultAccentPalette.strong);
    expect(vars["--ds-accent-pressed"]).toBe(defaultAccentPalette.pressed);
  });
  it("temas válidos mantêm o comportamento", () => {
    for (const theme of Object.keys(ACCENT_PALETTES) as (keyof typeof ACCENT_PALETTES)[]) {
      expect(accentForTheme(theme)).toBe(ACCENT_PALETTES[theme].strong.toLowerCase());
      expect(accentStyleVars(theme)["--ds-accent-strong"]).toBe(ACCENT_PALETTES[theme].strong);
    }
  });
});
