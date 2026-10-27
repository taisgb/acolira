export function analyticsRange(days: 7 | 30 | 90) {
  const to = new Date();
  to.setUTCHours(0, 0, 0, 0);
  const from = new Date(to);
  // UTC bounds are [from, to) in the API. Include today in a `days`-day range.
  from.setUTCDate(from.getUTCDate() - (days - 1));
  to.setUTCDate(to.getUTCDate() + 1);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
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
