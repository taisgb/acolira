import { expect, it } from "vitest";
import { formatPurgeDate, retentionMetrics, RETENTION_SIMULATION_NOTICE } from "../../src/features/admin/feedback/retention";

it("keeps the fixed simulation notice", () => {
  expect(RETENTION_SIMULATION_NOTICE).toBe("Simulação. Nenhum relato é removido automaticamente.");
});

it("formats the predicted date in pt-BR and hides it when absent or invalid", () => {
  expect(formatPurgeDate("2027-05-10T15:00:00.000Z")).toBe("10/05/2027");
  expect(formatPurgeDate(null)).toBeNull();
  expect(formatPurgeDate(undefined)).toBeNull();
  expect(formatPurgeDate("nope")).toBeNull();
});

it("builds the summary metrics from the API summary without hardcoding deadlines", () => {
  const metrics = retentionMetrics({
    referenceAt: "2026-11-11T00:00:00.000Z",
    resolvedDays: 90,
    newDays: 180,
    totalWithMessage: 10,
    notSubject: 2,
    wouldPurgeNow: 3,
    wouldPurgeNowByRule: { RESOLVED_90D: 2, NEW_180D: 1 },
    dueNext30Days: 4,
    dueNext30DaysByRule: { RESOLVED_90D: 3, NEW_180D: 1 },
  });
  expect(metrics.map((m) => [m.key, m.value])).toEqual([["now-resolved", 2], ["now-new", 1], ["next-30", 4]]);
  expect(metrics[0].hint).toContain("90");
  expect(metrics[1].hint).toContain("180");
  expect(metrics[2].hint).toBe("3 resolvidos, 1 novos");
});
