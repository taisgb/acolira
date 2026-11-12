import { describe, expect, it } from "vitest";
import { paletteForHex } from "@acolira/design-tokens";
import { accentForTheme } from "../../src/features/professional-space/model/professional-space";
function luminance(hex: string) {
  return [1,3,5].reduce((sum, index, i) => {
    const c=parseInt(hex.slice(index,index+2),16)/255;
    return sum+(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]!;
  },0);
}
describe("custom professional color", () => {
  it.each(["#FFFFFF", "#FFFF00", "#00FF00", "#000000", "#123abc", "#FF00FF"])("keeps readable contrast for %s", hex => {
    const palette=paletteForHex(hex)!;
    expect(1.05/(luminance(palette.strong)+.05)).toBeGreaterThanOrEqual(7);
    expect(1.05/(luminance(palette.pressed)+.05)).toBeGreaterThanOrEqual(7);
    for(const surface of [palette.soft,palette.faint]) expect((luminance(surface)+.05)/(luminance(palette.strong)+.05)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(["red", "#FFF", "#12345678", "url(x)", "#GGGGGG"])("rejects invalid color %s", hex => expect(paletteForHex(hex)).toBeNull());
  it("preserves existing themes and uses HEX only when supplied", () => {
    expect(accentForTheme("PLUM")).toBe("#70566d");
    expect(accentForTheme("PLUM",null)).toBe("#70566d");
    expect(accentForTheme("PLUM","#112233")).toBe("#112233");
  });
  it("keeps the original web accent of every theme", () => {
    const original = { SAGE: "#365d4c", TEAL: "#2f6661", BLUE: "#49677d", PLUM: "#70566d", TERRACOTTA: "#8a5d4a", NEUTRAL: "#59635e" } as const;
    for (const [theme, hex] of Object.entries(original)) expect(accentForTheme(theme as keyof typeof original)).toBe(hex);
  });
});
