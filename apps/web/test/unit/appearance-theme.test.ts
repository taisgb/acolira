import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APPEARANCE, appearanceCss } from "@acolira/design-tokens";
import { appearanceStorageKey, parseAppearance } from "../../src/shared/hooks/useAppearance";

describe("web appearance", () => {
  it("uses isolated keys per account and host", () => {
    expect(appearanceStorageKey("psych-1", "localhost:5172"))
      .not.toBe(appearanceStorageKey("patient-1", "localhost:5172"));
    expect(appearanceStorageKey("psych-1", "localhost:5172"))
      .not.toBe(appearanceStorageKey("psych-1", "acolira.com.br"));
  });
  it("ignores unsupported stored values", () => {
    expect(parseAppearance("dark")).toBe("dark");
    expect(parseAppearance("light")).toBe("light");
    expect(parseAppearance("invalid")).toBe("light");
    expect(parseAppearance(null)).toBe("light");
  });
  it("scopes dark surfaces to a Shell and keeps brand variables independent", () => {
    const css = readFileSync(new URL("../../src/app/_components/Shell.appearance.module.css", import.meta.url), "utf8");
    expect(css).toContain('.appearanceRoot[data-appearance="dark"]');
    expect(appearanceCss()).toContain(':root[data-appearance="dark"]');
    expect(APPEARANCE.dark.canvas).toBe("#16201B");
    expect(css).not.toContain("--cream:");
    expect(css).not.toContain('--ds-brand:');
    expect(css).not.toContain('--ds-on-brand:');
  });
});
