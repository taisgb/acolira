import { analyticsRange } from "@/features/professional/model/psychologist";

/** Períodos de consulta do acompanhamento. "ALL" respeita o histórico autorizado pelo vínculo. */
export type CarePeriod = 7 | 30 | 90 | "ALL";

export const CARE_PERIODS: readonly CarePeriod[] = [7, 30, 90, "ALL"];

/** Limite superior aceito pela API de indicadores; o backend recorta pelo histórico autorizado. */
const AVAILABLE_DAYS = 366;

export function periodLabel(period: CarePeriod) {
  return period === "ALL" ? "Período disponível" : `Últimos ${period} dias`;
}

/** Intervalo UTC [from, to) para os indicadores descritivos. */
export function periodRange(period: CarePeriod) {
  if (period !== "ALL") return analyticsRange(period);
  const to = new Date();
  to.setUTCHours(0, 0, 0, 0);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (AVAILABLE_DAYS - 1));
  to.setUTCDate(to.getUTCDate() + 1);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/** Limite inferior para listas cronológicas; sem limite quando o período é o disponível. */
export function periodStart(period: CarePeriod): string | null {
  if (period === "ALL") return null;
  return `${periodRange(period).from}T00:00:00.000Z`;
}
