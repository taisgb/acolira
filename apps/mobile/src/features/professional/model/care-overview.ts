/** Dados agregados sem notas, respostas ou textos clínicos. */
export type CarePatientOverview = {
  patientId:string;
  activeGoals:number; proposedGoals:number; completedGoals:number; observations7Days:number;
  activeAssignments:number; inProgressSessions:number; completedSessions7Days:number;
};
export type CareOverview = {
  goalsAvailable:boolean;
  totals:Omit<CarePatientOverview,'patientId'|'completedGoals'>;
  patients:CarePatientOverview[];
};
export type PatientListOverview = {
  total:number;
  patients: {id:string;relationshipId:string;displayName:string;lastRecordedAt:string|null;recordsThisWeek:number;records30Days:number;dailyCounts:number[];topEmotions:{code:string;name:string;count:number}[]}[];
};
