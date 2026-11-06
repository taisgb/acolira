import type { CareGoal } from "@/lib/types";

/** Contagem operacional de check-ins, não mede melhora emocional nem pontua a pessoa. */
export function weeklyFrequencyProgress(goal: CareGoal): { done: number; target: number } | null {
  if (goal.status !== "ACTIVE") return null;
  let target: number | null = null;
  if (goal.trackingType === "FREQUENCY") {
    target = goal.frequencyTarget ?? null;
  } else if ((goal.trackingType ?? "QUANTITATIVE") === "QUANTITATIVE"
    && /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(goal.unit.trim())) {
    target = goal.target;
  }
  if (target === null || !Number.isInteger(target) || target < 1 || target > 7) return null;

  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 12);
  const dates = new Set<string>();
  for (let day = 0; day < 7; day += 1) {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + day, 12);
    dates.add(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
  }
  const completedDates = new Set<string>();
  for (const row of goal.observations) {
    if ("kind" in row && row.kind === "CHECKIN" && row.outcome === "DONE" && dates.has(row.date)) {
      completedDates.add(row.date);
    }
  }
  return { done: completedDates.size, target };
}
