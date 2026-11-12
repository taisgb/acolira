import { localDayRange, localDayStartIso } from "@/lib/calendar-date";
import { analyticsRange } from "@/features/professional/model/psychologist";

/** Períodos de consulta do acompanhamento. "ALL" respeita o histórico autorizado pelo vínculo. */
export type CarePeriod = 7 | 30 | 90 | "ALL";

export const CARE_PERIODS: readonly CarePeriod[] = [7, 30, 90, "ALL"];

/** Limite superior aceito pela API de indicadores; o backend recorta pelo histórico autorizado. */
const AVAILABLE_DAYS = 366;

export function periodLabel(period: CarePeriod) {
  return period === "ALL" ? "Período disponível" : `Últimos ${period} dias`;
}

/**
 * Dias enviados à API (`days`): em visões individuais o servidor monta a janela no calendário do PACIENTE;
 * o aparelho da psicóloga não calcula from/to. "ALL" pede o máximo permitido.
 */
export function periodDays(period: CarePeriod): number {
  return period === "ALL" ? AVAILABLE_DAYS : period;
}

/** Intervalo [from, to) em datas de calendário locais do aparelho; serve apenas de limite inferior das listas cronológicas e de reserva sem `window`. */
export function periodRange(period: CarePeriod) {
  if (period !== "ALL") return analyticsRange(period);
  return localDayRange(AVAILABLE_DAYS);
}

/** Limite inferior para listas cronológicas; sem limite quando o período é o disponível. */
export function periodStart(period: CarePeriod): string | null {
  if (period === "ALL") return null;
  return localDayStartIso(periodRange(period).from);
}
