import { describe, expect, it } from "vitest";
import { adaptiveAccent, contrastRatio } from "../src";

describe("adaptiveAccent", () => {
  it.each(["#FFFFFF", "#000000", "#E8D5CB", "#D6E8D8", "#365D4C", "#808080"])(
    "preserva identidade e contraste para %s",
    (hex) => {
      const result = adaptiveAccent(hex);
      expect(result.brand).toBe(hex);
      expect(contrastRatio(result.brand, result.onBrand)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(result.action, result.onAction)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("recusa cores inválidas e utiliza o fallback institucional", () => {
    const result = adaptiveAccent("url(javascript:x)");
    expect(result.brand).toBe("#365D4C");
  });
});
