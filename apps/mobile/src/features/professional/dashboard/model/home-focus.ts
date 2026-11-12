/** Server-enforced access tier. Never infer tier from the visual theme or patient limit. */
export type HomeFocusMode = 'BASIC' | 'INSIGHTS' | 'ADVANCED';
export type HomeFocusPatient = {
  patientId: string;
  displayName: string;
  previousDays: number;
  currentDays: number;
  lastRecordAt: string | null;
};
export type ProfessionalHomeFocus = {
  mode: HomeFocusMode;
  goalsAvailable: boolean;
  coverage: {totalPatients: number; eligiblePatients: number; recentPatients: number};
  inactive: {count: number; patients: HomeFocusPatient[]};
  frequency: {count: number; patients: HomeFocusPatient[]};
  comparison: null | {
    eligiblePatients: number;
    previousDays: number;
    currentDays: number;
    previousRate: number;
    currentRate: number;
  };
};
