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

export function summarizeFocus(rows: readonly HomeFocusRow[], mode: HomeFocusMode, goalsAvailable: boolean, todayUtcMs: number) {
  if (mode === 'BASIC') return {
    mode, goalsAvailable,
    coverage: {totalPatients: 0, eligiblePatients: 0, recentPatients: 0},
    inactive: {count: 0, patients: [] as HomeFocusPatient[]},
    frequency: {count: 0, patients: [] as HomeFocusPatient[]},
    comparison: null,
  };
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
    const eligibleForRecency = availableSince <= todayUtcMs - 7 * 86400000;
    // Include a record created today; the comparative rate still uses complete UTC days.
    const hasRecentRecord = lastSevenDays > 0 || (lastRecordAt !== null && lastRecordMs >= todayUtcMs);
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
    const windowComplete=availableSince<=todayUtcMs-28*86400000;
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
