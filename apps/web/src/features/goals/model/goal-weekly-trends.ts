import type { CareGoal } from "@/lib/types";

/** Estatísticas descritivas, não métricas de melhora clínica. Não avalia dias sem registro. */
export type GoalWeek = {
  from: string; to: string; label: string;
  done: number; partial: number; notDone: number; noOpportunity: number; records: number;
};

function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function startOfWeek(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  day.setDate(day.getDate() - (day.getDay() + 6) % 7);
  return day;
}
function shift(date: Date, offset: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  next.setDate(next.getDate() + offset);
  return next;
}
function short(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(date);
}
export function frequencyTarget(goal: CareGoal): number | null {
  if (goal.trackingType === "FREQUENCY") return goal.frequencyTarget ?? null;
  // Compatibilidade explícita com metas antigas cuja unidade de medida era dia(s).
  if ((goal.trackingType ?? "QUANTITATIVE") === "QUANTITATIVE" &&
    /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(goal.unit.trim()) &&
    goal.target != null && Number.isInteger(goal.target) && goal.target >= 1 && goal.target <= 7)
    return goal.target;
  return null;
}
export function goalWeeks(goal: CareGoal, now = new Date()): GoalWeek[] {
  const monday = startOfWeek(now);
  const records = goal.observations.filter(
    (item): item is Extract<CareGoal["observations"][number], { kind: "CHECKIN" }> =>
      "kind" in item && item.kind === "CHECKIN",
  );
  return Array.from({ length: 4 }, (_, index) => {
    const fromDate = shift(monday, (index - 3) * 7);
    const toDate = shift(fromDate, 6);
    const from = isoDay(fromDate), to = isoDay(toDate);
    // Um dia não é contabilizado duas vezes, mesmo com registros legados inconsistentes.
    const unique = new Map<string, (typeof records)[number]>();
    for (const record of records) {
      if (record.date >= from && record.date <= to) unique.set(record.date, record);
    }
    const entries = [...unique.values()];
    return {
      from, to, label: `${short(fromDate)} – ${short(toDate)}`,
      done: entries.filter(item => item.outcome === "DONE").length,
      partial: entries.filter(item => item.outcome === "PARTIAL").length,
      notDone: entries.filter(item => item.outcome === "NOT_DONE").length,
      noOpportunity: entries.filter(item => item.outcome === "NO_OPPORTUNITY").length,
      records: entries.length,
    };
  });
}
