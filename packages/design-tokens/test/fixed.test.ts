import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMOTION_FALLBACK_COLORS, EMOTION_FIXED_COLORS } from "../src/fixed";

const EXPECTED = {
  JOY: ["#916000", "#FFF2CA"],
  TRANQUILITY: ["#2C7863", "#E8F5ED"],
  ANXIETY: ["#A9503F", "#FBE8E3"],
  SADNESS: ["#3F6F9D", "#E8F1FA"],
  ANGER: ["#A83C42", "#FBE7E7"],
  FEAR: ["#7351A0", "#F0E9FA"],
  GUILT: ["#866027", "#F8F0E1"],
  FRUSTRATION: ["#98552C", "#FAECE1"],
  SHAME: ["#8D5578", "#F7EAF2"],
  LONELINESS: ["#50678A", "#EBF0F8"],
  HOPE: ["#40733C", "#EDF5DF"],
  AFFECTION: ["#B76E79", "#F8ECEF"],
  RELIEF: ["#267885", "#E4F5F5"],
} as const;

describe("cores fixas de emoção", () => {
  it("tabela congelada: 13 emoções com os valores atuais", () => {
    expect(Object.keys(EMOTION_FIXED_COLORS)).toHaveLength(13);
    for (const [code, [foreground, background]] of Object.entries(EXPECTED)) {
      expect(EMOTION_FIXED_COLORS[code as keyof typeof EMOTION_FIXED_COLORS]).toEqual({ foreground, background });
    }
  });

  it("fallback congelado", () => {
    expect(EMOTION_FALLBACK_COLORS).toEqual({ foreground: "#526860", background: "#EDF2EF" });
  });

  it("web e mobile não contêm mais hex literal de emoção", () => {
    const files = [
      "../../../apps/web/src/features/emotions/model/emotion-colors.ts",
      "../../../apps/mobile/src/features/emotions/model/emotion-presentation.ts",
    ];
    for (const file of files) {
      const src = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(src.match(/#[0-9a-fA-F]{6}\b/g) ?? []).toEqual([]);
    }
  });
});
