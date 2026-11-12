import { expect, it } from "vitest";
import { buildRevealRequest, REVEAL_REASONS } from "../../src/features/admin/feedback/reveal-reasons";

it("lists the five predefined reasons with Portuguese labels", () => {
  expect(REVEAL_REASONS.map((r) => r.code)).toEqual([
    "AUTHOR_SUPPORT",
    "BUG_INVESTIGATION",
    "SECURITY_OR_ABUSE",
    "DATA_SUBJECT_REQUEST",
    "OTHER",
  ]);
  expect(REVEAL_REASONS.find((r) => r.code === "OTHER")?.label).toBe("Outro");
});
it("requires a reason; justification is optional except for OTHER", () => {
  expect(buildRevealRequest("", "")).toBeNull();
  expect(buildRevealRequest("AUTHOR_SUPPORT", "")).toEqual({ reasonCode: "AUTHOR_SUPPORT" });
  expect(buildRevealRequest("AUTHOR_SUPPORT", "   ")).toEqual({ reasonCode: "AUTHOR_SUPPORT" });
  expect(buildRevealRequest("OTHER", "")).toBeNull();
  expect(buildRevealRequest("OTHER", "curto")).toBeNull();
  expect(buildRevealRequest("OTHER", "  Motivo suficiente  ")).toEqual({ reasonCode: "OTHER", justification: "Motivo suficiente" });
});
it("rejects a sent justification outside 10-200 characters", () => {
  expect(buildRevealRequest("BUG_INVESTIGATION", "curto")).toBeNull();
  expect(buildRevealRequest("BUG_INVESTIGATION", "x".repeat(201))).toBeNull();
  expect(buildRevealRequest("BUG_INVESTIGATION", "x".repeat(200))).toEqual({ reasonCode: "BUG_INVESTIGATION", justification: "x".repeat(200) });
});
