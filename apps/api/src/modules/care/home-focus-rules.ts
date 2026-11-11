/**
 * Fuso usado para contar DIAS DE CALENDÁRIO nos indicadores de atividade da psicóloga.
 * Não existe fuso por paciente/registro no modelo (emotional_records guarda apenas o
 * instante em timestamptz), então vale um fallback único, configurável por
 * ACTIVITY_TIME_ZONE. Fuso por paciente é pendência de produto.
 */
export const DEFAULT_ACTIVITY_TIME_ZONE = 'America/Sao_Paulo';
const DAY_MS = 86400000;

export function isValidTimeZone(timeZone: string): boolean {
  try { new Intl.DateTimeFormat('en-US', {timeZone}); return true; } catch { return false; }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function parts(instantMs: number, timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    formatters.set(timeZone, f);
  }
  const out: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(instantMs))) if (part.type !== 'literal') out[part.type] = Number(part.value);
  return out as {year: number; month: number; day: number; hour: number; minute: number; second: number};
}

/** Dia de calendário (YYYY-MM-DD) do instante no fuso informado. */
export function calendarDay(instant: Date | number | string, timeZone: string): string {
  const ms = instant instanceof Date ? instant.getTime() : typeof instant === 'number' ? instant : Date.parse(instant);
  const p = parts(ms, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

/** Diferença em dias de calendário (to - from) no fuso informado. */
export function calendarDaysBetween(from: Date | number | string, to: Date | number | string, timeZone: string): number {
  return dayNumber(calendarDay(to, timeZone)) - dayNumber(calendarDay(from, timeZone));
}

/** Instante (UTC ms) em que começa o dia de calendário `day` no fuso informado. */
export function startOfCalendarDayMs(day: string, timeZone: string): number {
  const wall = Date.parse(`${day}T00:00:00Z`);
  let guess = wall;
  for (let i = 0; i < 3; i += 1) {
    const p = parts(guess, timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const delta = wall - shown;
    if (delta === 0) break;
    guess += delta;
  }
  return guess;
}

/** Início (instante) do dia de calendário local do instante `nowMs`, deslocado em `offsetDays` dias. */
export function startOfLocalDayMs(nowMs: number, timeZone: string, offsetDays = 0): number {
  const day = new Date((dayNumber(calendarDay(nowMs, timeZone)) + offsetDays) * DAY_MS).toISOString().slice(0, 10);
  return startOfCalendarDayMs(day, timeZone);
}

export type HomeFocusMode = 'BASIC' | 'INSIGHTS' | 'ADVANCED';
export type HomeFocusPatient = {
  patientId: string;
  displayName: string;
  previousDays: number;
  currentDays: number;
  lastRecordAt: string | null;
};
export type HomeFocusRow = {
  patient_id: string;
  display_name: string;
  history_access_from: Date | string;
  started_at: Date | string;
  previous_days: string;
  current_days: string;
  last_seven_days: string;
  last_record_at?: Date | string | null;
};

export function summarizeFocus(rows: readonly HomeFocusRow[], mode: HomeFocusMode, goalsAvailable: boolean, todayStartMs: number, timeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {
  if (mode === 'BASIC') return {
    mode, goalsAvailable,
    coverage: {totalPatients: 0, eligiblePatients: 0, recentPatients: 0},
    inactive: {count: 0, patients: [] as HomeFocusPatient[]},
    frequency: {count: 0, patients: [] as HomeFocusPatient[]},
    comparison: null,
  };
  // Início dos dias de calendário locais (sem somar 24h fixas: seguro com horário de verão).
  const dayStart=(offset:number)=>startOfLocalDayMs(todayStartMs+3600000,timeZone,offset);
  const inactive: HomeFocusPatient[]=[];
  const frequency: HomeFocusPatient[]=[];
  let coverageEligible=0;
  let coverageRecent=0;
  let comparable=0;
  let previousTotal=0;
  let currentTotal=0;
  for (const row of rows) {
    const availableSince=Math.max(new Date(row.started_at).getTime(),new Date(row.history_access_from).getTime());
    const previousDays=Number(row.previous_days);
    const currentDays=Number(row.current_days);
    const lastSevenDays=Number(row.last_seven_days);
    if (![availableSince,previousDays,currentDays,lastSevenDays].every(Number.isFinite)) continue;
    if (previousDays<0||previousDays>14||currentDays<0||currentDays>14||lastSevenDays<0||lastSevenDays>7) continue;
    const rawLastRecord = row.last_record_at == null ? null : new Date(row.last_record_at);
    const lastRecordMs = rawLastRecord?.getTime() ?? NaN;
    const lastRecordAt = Number.isFinite(lastRecordMs) && lastRecordMs >= availableSince
      ? rawLastRecord!.toISOString() : null;
    const eligibleForRecency = availableSince <= dayStart(-7);
    // Include a record created today; the comparative rate still uses complete local calendar days.
    const hasRecentRecord = lastSevenDays > 0 || (lastRecordAt !== null && lastRecordMs >= todayStartMs);
    if (eligibleForRecency) {
      coverageEligible += 1;
      if (hasRecentRecord) coverageRecent += 1;
    }
    const candidate = {
      patientId:row.patient_id, displayName:row.display_name,
      previousDays, currentDays, lastRecordAt,
    };
    // Operational absence, not a clinical diagnosis.
    if (eligibleForRecency && !hasRecentRecord) inactive.push(candidate);
    const windowComplete=availableSince<=dayStart(-28);
    if (windowComplete) {
      comparable+=1;previousTotal+=previousDays;currentTotal+=currentDays;
      // Mutually exclusive with 'inactive'; exclude unreliable one-off drops.
      if (lastSevenDays>0&&previousDays>=4&&previousDays-currentDays>=3&&currentDays*2<=previousDays) frequency.push(candidate);
    }
  }
  inactive.sort((a,b) => {
    if (a.lastRecordAt === null) return b.lastRecordAt === null ? a.displayName.localeCompare(b.displayName,'pt-BR') : -1;
    if (b.lastRecordAt === null) return 1;
    return a.lastRecordAt.localeCompare(b.lastRecordAt) || a.displayName.localeCompare(b.displayName,'pt-BR');
  });
  return {
    mode,goalsAvailable,
    coverage:{totalPatients:rows.length,eligiblePatients:coverageEligible,recentPatients:coverageRecent},
    inactive:{count:inactive.length,patients:inactive.slice(0,60)},
    frequency:{count:frequency.length,patients:frequency.slice(0,60)},
    comparison:mode==='ADVANCED'&&comparable>0
      ?{eligiblePatients:comparable,previousDays:previousTotal,currentDays:currentTotal,
        previousRate:Math.round(previousTotal/(14*comparable)*100),
        currentRate:Math.round(currentTotal/(14*comparable)*100)}
      :null,
  };
}
