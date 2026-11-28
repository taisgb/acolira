import { describe, expect, it } from "vitest";
import { APPEARANCE, appearanceCss, contrastRatio } from "../src/index";

describe("appearance semantics", () => {
  it("destructive backgrounds use their action token instead of danger text", () => {
    expect(appearanceCss()).toContain("--ds-legacy-color-destructive: var(--ds-appearance-danger-fill)");
  });
  for (const mode of ["light", "dark"] as const) {
    it(`${mode} keeps destructive action text readable on its own background`, () => {
      const values = APPEARANCE[mode];
      expect(contrastRatio(values.onDanger, values.dangerFill)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${mode} keeps normal text readable on every neutral surface`, () => {
      const values = APPEARANCE[mode];
      for (const background of [values.canvas, values.surface, values.quiet, values.subtle]) {
        expect(contrastRatio(values.ink, background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(values.muted, background)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
  it("document appearance never overwrites identity or emotion variables", () => {
    const css = appearanceCss();
    expect(css).toContain(':root[data-appearance="dark"]');
    expect(css).not.toMatch(/--(?:primary|ds-brand|ds-on-brand|ds-accent|emotion)[\w-]*:/);
  });
});
