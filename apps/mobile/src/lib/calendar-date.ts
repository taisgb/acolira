/**
 * Datas de calendário (`YYYY-MM-DD`) sem fuso horário.
 * A aritmética é feita sobre ano/mês/dia; nenhum instante é convertido para UTC para decidir o dia.
 * Módulo puro e sem dependências: a mesma cópia existe em apps/web/src/lib/calendar-date.ts.
 */
const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

function parts(key: string): [number, number, number] | null {
  const match = KEY.exec(key);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return [year, month, day];
}
const pad = (value: number, size = 2) => String(value).padStart(size, "0");
const toKey = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

export function isCalendarDate(value: unknown): value is string {
  return typeof value === "string" && parts(value) !== null;
}

/** Soma (ou subtrai) dias corridos a uma data de calendário. Não depende de fuso nem de horário de verão. */
export function addDays(key: string, amount: number): string {
  const p = parts(key);
  if (!p) throw new RangeError("Data de calendário inválida");
  const next = new Date(Date.UTC(p[0], p[1] - 1, p[2] + amount));
  return toKey(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** Data de calendário de um instante no fuso local do aparelho. */
export function localDateKey(date: Date): string {
  return toKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Hoje no fuso local do aparelho. */
export function todayLocal(now: Date = new Date()): string {
  return localDateKey(now);
}

/** Data de calendário de um instante em um fuso IANA informado (ex.: o da psicóloga). Retorna null se o fuso for rejeitado. */
export function dateKeyInTimeZone(date: Date, timeZone: string): string | null {
  try {
    const found = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const get = (type: string) => found.find(part => part.type === type)?.value;
    const year = Number(get("year")), month = Number(get("month")), day = Number(get("day"));
    return Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day) ? toKey(year, month, day) : null;
  } catch { return null; }
}

/** Intervalo [from, to) de `days` dias terminando hoje (inclusive), em datas locais do aparelho. */
export function localDayRange(days: number, now: Date = new Date()): { from: string; to: string } {
  const today = todayLocal(now);
  return { from: addDays(today, -(days - 1)), to: addDays(today, 1) };
}

/** `count` datas consecutivas, da mais antiga à mais recente, terminando em `end`. */
export function daysEndingAt(end: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(end, index - (count - 1)));
}

/** 0 = domingo … 6 = sábado. */
export function weekdayIndex(key: string): number {
  const p = parts(key);
  if (!p) throw new RangeError("Data de calendário inválida");
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

/** "seg" */
export function weekdayShortLabel(key: string): string { return WEEKDAYS[weekdayIndex(key)]!; }

/** "5 nov" */
export function dayMonthLabel(key: string): string {
  const p = parts(key);
  if (!p) return key;
  return `${p[2]} ${MONTHS[p[1] - 1]}`;
}

/** "05/11/2026" */
export function dateBRLabel(key: string): string {
  const p = parts(key);
  return p ? `${pad(p[2])}/${pad(p[1])}/${pad(p[0], 4)}` : key;
}

/** "05/11" */
export function dayMonthNumericLabel(key: string): string {
  const p = parts(key);
  return p ? `${pad(p[2])}/${pad(p[1])}` : key;
}

/** Instante ISO do início do dia local do aparelho para uma data de calendário. */
export function localDayStartIso(key: string): string {
  const p = parts(key);
  if (!p) throw new RangeError("Data de calendário inválida");
  return new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0).toISOString();
}

/**
 * Série diária com exatamente `count` dias. Dias ausentes são preenchidos por `empty`, na sequência de datas.
 * Se a resposta já traz `count` ou mais dias, a janela termina no último dia recebido (datas do servidor, sem reinterpretar).
 * Caso contrário termina em `fallbackEnd`, ou no último dia recebido se este for posterior.
 */
export function fillDailySeries<T extends { date: string }>(rows: readonly T[], count: number, fallbackEnd: string, empty: (date: string) => T): T[] {
  const valid = rows.filter(row => isCalendarDate(row.date)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = valid[valid.length - 1]?.date;
  const end = last && (valid.length >= count || last > fallbackEnd) ? last : fallbackEnd;
  const byDate = new Map(valid.map(row => [row.date, row] as const));
  return daysEndingAt(end, count).map(date => byDate.get(date) ?? empty(date));
}
