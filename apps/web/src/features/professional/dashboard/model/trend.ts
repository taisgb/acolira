import { dateKeyInTimeZone, dayMonthLabel, fillDailySeries, todayLocal } from "@/lib/calendar-date";
import type { ProfessionalOverview } from "@/lib/types";

export const TREND_DAYS = 30;
export type TrendDay = { date: string; recordCount: number; meanIntensity: number | null };

/**
 * Série de 30 dias para o gráfico. Com a API nova ela já vem completa e as datas do servidor são usadas como estão.
 * Com a API anterior (só dias com registro) os dias ausentes são preenchidos na sequência de datas de calendário,
 * terminando hoje no fuso informado (ou no do aparelho), sem conversão para UTC.
 */
export function buildTrendDays(overview: Pick<ProfessionalOverview, "daily" | "timeZone">, now: Date = new Date()): TrendDay[] {
  const end = (overview.timeZone ? dateKeyInTimeZone(now, overview.timeZone) : null) ?? todayLocal(now);
  return fillDailySeries<TrendDay>(overview.daily, TREND_DAYS, end, date => ({ date, recordCount: 0, meanIntensity: null }));
}

/** Dias com média disponível (dias sem registro não valem zero). */
export const observedDays = (days: readonly TrendDay[]) => days.filter(day => day.recordCount > 0 && day.meanIntensity != null);

/** Rótulos do eixo: início e a cada 7 dias, mais o último dia. */
export function trendAxisLabels(days: readonly TrendDay[]): { index: number; label: string }[] {
  const last = days.length - 1;
  return [0, 1, 2, 3, 4].map(week => Math.min(week * 7, last)).map(index => ({ index, label: dayMonthLabel(days[index]!.date) }));
}
