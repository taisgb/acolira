import { describe, expect, it } from "vitest";
import { nativeColors } from "../src";

const KEYS = [
  "background", "surface", "surfaceMuted", "surfaceWarm", "primary", "primaryPressed", "primarySoft",
  "primaryFaint", "text", "textMuted", "textSubtle", "textOnAction", "border", "danger", "dangerSoft", "warning",
  "warningSoft", "positive",
];

describe("nativeColors", () => {
  it("tem exatamente as chaves esperadas, todas hex #RRGGBB", () => {
    expect(Object.keys(nativeColors).sort()).toEqual([...KEYS].sort());
    for (const v of Object.values(nativeColors)) expect(v).toMatch(/^#[0-9A-F]{6}$/);
  });
  it("é congelado em tempo de execução", () => {
    expect(Object.isFrozen(nativeColors)).toBe(true);
    expect(() => { (nativeColors as Record<string, string>).primary = "#000000"; }).toThrow();
  });
});
