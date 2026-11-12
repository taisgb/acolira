import { localDayRange } from "@/lib/calendar-date";

/** Intervalo [from, to) em datas de calendário locais do aparelho; inclui hoje em um período de `days` dias. */
export function analyticsRange(days: 7 | 30 | 90) {
  return localDayRange(days);
}

export function dateTime(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function sessionStatus(status: string) {
  if (status === "IN_PROGRESS") return "Em andamento";
  if (status === "COMPLETED") return "Concluída";
  if (status === "ABANDONED") return "Encerrada";
  return status;
}

export function assignmentStatus(status: string) {
  if (status === "ACTIVE") return "Ativa";
  if (status === "COMPLETED") return "Concluída";
  if (status === "CANCELLED") return "Cancelada";
  if (status === "EXPIRED") return "Expirada";
  return status;
}
