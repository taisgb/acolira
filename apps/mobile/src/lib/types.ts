export type Role = "PATIENT" | "PSYCHOLOGIST" | "ADMIN";

export type FeedbackCategory = "BUG" | "CONFUSING" | "SUGGESTION" | "POSITIVE" | "OTHER";

export type FeedbackCreated = {
  id: string;
  status: "NEW" | "REVIEWING" | "PLANNED" | "RESOLVED" | "REJECTED";
  createdAt: string;
};

export type User = {
  id: string;
  email: string;
  role: Role;
  displayName: string;
  emailVerified: boolean;
  timeZone?: string | null;
  timeZoneSource?: "DEVICE" | "MANUAL" | null;
  createdAt: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
};

export type EmotionVariant = {
  isActive?: boolean;
  id: string;
  code: string;
  name: string;
  displayOrder: number;
};

export type Emotion = {
  isActive?: boolean;
  id: string;
  code: string;
  name: string;
  valence: "POSITIVE" | "NEGATIVE";
  displayOrder: number;
  variants: EmotionVariant[];
};

export type EmotionalRecord = {
  contextTags?:string[];
  contextAnalysisAllowed?:boolean;
  id: string;
  clientGeneratedId: string | null;
  version: number;
  patientId: string;
  emotionId: string;
  emotionVariantId: string | null;
  intensity: number;
  occurredAt: string;
  context: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Relationship = {
  id: string;
  psychologistId: string;
  patientId: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  historyAccessFrom: string;
};

export type HistoryScope = "NONE" | "LAST_30_DAYS" | "LAST_90_DAYS" | "ALL_HISTORY";

export type HistoryConsent = {
  id: string;
  relationshipId: string;
  scope: HistoryScope;
  historyAccessFrom: string;
  createdAt: string;
  revokedAt: string | null;
};

export type SessionItem = {
  id: string;
  clientGeneratedId: string | null;
  version: number;
  authoredAt: string;
  patientId: string;
  type: "TEXT" | "AUDIO";
  content: string | null;
  durationSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  discussedAt?: string | null;
};


export type ToolField =
  | { kind: "text"; min: number; max: number }
  | { kind: "number"; min: number; max: number; integer: boolean }
  | { kind: "boolean" }
  | { kind: "choice"; options: { id: string; label: string }[] }
  | { kind: "emotion" }
  | { kind: "date_time" }
  | { kind: "reference"; source: "answer" | "config" | "artifact"; key: string }
  | { kind: "list"; min: number; max: number; item: ToolField; unique: boolean; exclusive?: string[] }
  | { kind: "object"; fields: { key: string; required: boolean; field: ToolField }[]; minFilled: number };

export type ToolPredicate = {
  source: "answer" | "config" | "session";
  key: string;
  op: "eq" | "in" | "exists" | "missing";
  value?: string | boolean | string[];
};

export type ToolStep = {
  id: string;
  key: string;
  type: string;
  title: string;
  description: string;
  required: boolean;
  order: number;
  condition: { all: ToolPredicate[] } | null;
  config: {
    originalComponent: string;
    sourceLogic: string;
    requiredSource: string;
    answer: ToolField | null;
    repeatBy?: string;
    sourceKeys?: string[];
    prefix?: string;
    timerSeconds?: number[];
    interruptible?: true;
    phase?: "MAIN" | "PLAN" | "REVIEW" | "CREATE" | "USE";
    minCombinedItems?: number;
    durationFrom?: string; durationDivisor?: number; technicalDescription?: string;
    [key:string]: unknown;
  };
};

export type ToolDefinition = {
  schemaVersion: 1;
  code: string;
  name: string;
  slug: string;
  version: string;
  category: "SELF_GUIDED" | "THERAPEUTIC";
  usageLevel: "SELF_GUIDED" | "CLINICIAN_ASSIGNED" | "CLINICIAN_SUPERVISED";
  ownerType: "PLATFORM";
  estimatedDuration: string;
  description: string;
  source: { documentVersion: string; sha256: string; blocks: unknown[] };
  approaches: string[];
  goals: string[];
  topics: string[];
  rules: { firstAssignmentInstruction: boolean; requiresGuidance: boolean; requiresContentReview?: boolean; phases: ("MAIN" | "PLAN" | "REVIEW" | "CREATE" | "USE")[]; artifact: boolean };
  assignmentFields: { key: string; required: boolean; field: ToolField }[];
  defaults: Record<string, unknown>;
  steps: ToolStep[];
};

export type ToolSessionSummary = {
  toolName: string; toolCode: string; toolVersion: string;
  id: string;
  toolVersionId: string;
  status: "IN_PROGRESS" | "COMPLETED" | "ABANDONED";
  startedAt: string;
};

export type ToolSession = {
  id: string;
  patientId: string;
  assignmentId: string | null;
  toolVersionId: string;
  sourceEmotionalRecordId: string | null;
  artifactVersionId: string | null;
  status: "IN_PROGRESS" | "COMPLETED" | "ABANDONED";
  phase: string;
  revision: number;
  startedAt: string;
  lastSavedAt: string;
  completedAt: string | null;
  configuration: Record<string, unknown>;
  customInstruction: string | null;
  definition: ToolDefinition;
  draftAnswers: Record<string, unknown>;
  answers: { stepId: string; key: string; value: unknown }[];
  applicableStepKeys: string[];
  artifactContent: Record<string, unknown> | null;
  sourceContext: null | { status: "UNAVAILABLE" } | { status: "AVAILABLE"; emotionId: string; intensity: number; intensityScale: { min: 1; max: 5 }; context: string | null };
};

export type ToolArtifact = {
  id: string;
  status: "ACTIVE" | "ARCHIVED";
  versionId: string;
  version: number;
  session: ToolSession;
};

export type ToolCatalogItem = {
  id: string;
  toolVersionId: string;
  definition: ToolDefinition;
};

export type ToolAssignment = {
  toolName: string; toolCode: string; toolVersion: string;
  id: string;
  patientId: string;
  psychologistId: string;
  relationshipId: string;
  toolVersionId: string;
  customInstruction: string | null;
  configuration: Record<string, unknown>;
  availableFrom: string;
  availableUntil: string | null;
  allowReuse: boolean;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  createdAt: string;
  updatedAt: string;
};

export type PatientSummary = {
  id: string;
  displayName: string;
  relationshipId: string;
};

export type ProfessionalDashboard = {
  patientCount: number;
  pendingInvitationCount: number;
  recordCount24Hours: number;
  assignedToolCount: number;
  recordCount30Days: number;
  noteCount7Days: number;
  recentSharedNotes: { id: string; patientId: string; patientName: string; type: "TEXT" | "AUDIO"; sharedAt: string }[];
  patients: { id: string; displayName: string; lastRecordedAt: string | null; recordsThisWeek: number }[];
  daily: { date: string; recordCount: number; meanIntensity: number | null }[];
  timeZone?: string;
  recent: { id: string; patientId: string; patientName: string; emotionName: string; emotionCode: string; intensity: number; occurredAt: string }[];
};

export type ProfessionalPatientOverviewRow = PatientSummary & {
  fullName?: string | null;
  lastRecordedAt: string | null;
  recordsThisWeek: number;
  records30Days: number;
  dailyCounts: number[];
  topEmotions: { code: string; name: string; count: number }[];
};

export type ProfessionalPatientOverview = {
  total: number;
  counts: { all: number; withRecords: number; withoutRecords: number };
  patients: ProfessionalPatientOverviewRow[];
};

export type ProfessionalPatientDetail = PatientSummary & {
  startedAt: string;
  /** Nome cadastrado, exposto apenas à psicóloga com vínculo ativo. */
  fullName: string | null;
  /** Itens de "Para falar na sessão" visíveis sob as regras de RLS do vínculo. */
  sharedNotesCount: number;
};



export type AnalyticsQuality = { recordCount:number; completeAccessibleDays:number; daysWithRecords:number; coveragePercentage:number|null; daysWithoutRecords:string[]; partialDays:number; minimumRecords:number; minimumDays:number; sufficientForPatterns:boolean };
export type AnalyticsDaily = { date:string; coverage:string; recordCount:number; meanIntensity:number|null };
export type AnalyticsFrequency = { emotionId:string; code:string|null; name:string|null; count:number; percentage:number; meanIntensity:number|null };
export type Analytics = {
 patientId:string; relationshipId:string; interpretation:"DESCRIPTIVE_ONLY";
 window:{from:string;to:string;timezone:string;days:number;effectiveFrom:string|null;historyComplete:boolean;periodComplete:boolean};
 summary:{dataStatus:"HAS_RECORDS"|"INSUFFICIENT_DATA";recordCount:number;daysWithRecords:number;meanIntensity:number|null;lastRecordedAt:string|null;frequencies:AnalyticsFrequency[]};
 daily:AnalyticsDaily[]; quality:AnalyticsQuality;
 contextCounts?:{tag:string;recordCount:number}[];
 variability?:{status:string;intensityStandardDeviation:number|null};
 previous?:{window:Analytics["window"];summary:Analytics["summary"]};
 comparison?:{status:string;recordCountDelta:number|null;meanIntensityDelta:number|null;emotionShareChanges:{emotionId:string;percentagePointDelta:number}[]};
 timeline?:(AnalyticsFrequency & {days:AnalyticsDaily[]})[];
 patterns?:{status:string;timezone:string;heatmap:{weekday:number;hour:number;recordCount:number;meanIntensity:number|null;accessibleOccurrences:number}[];recurrences:{emotionId:string;name:string|null;recordCount:number;daysWithRecords:number}[]};
 insights?:{id:string;rule:string;text:string;sampleSize:number;days:number}[];
 contexts?:{tag:string;recordCount:number;daysWithRecords:number;meanIntensity:number|null;status:string;frequencies:AnalyticsFrequency[]}[]|null;
 contextCoverage?:{recordsWithSharedTags:number;totalRecords:number;minimumRecords:number}|null;
 preparation?:{sampleSize:number;insights:string[];questions:string[];limitations:string[];activities?:{status:string;count:number}[]}|null;
};
export type CareGoalObservation =
  | { id:string; value:number; createdAt:string }
  | { id:string; kind:"QUALITATIVE"; outcome:"PRACTICED"|"DIFFICULT"|"NOT_TODAY"; note?:string|null; createdAt:string }
  | { id:string; kind:"CHECKIN"; date:string; outcome:"DONE"|"PARTIAL"|"NOT_DONE"|"NO_OPPORTUNITY"; note?:string|null; createdAt:string };
export type CareGoal = {
  id:string;patientId:string;psychologistId:string;
  title:string;measurement:string;unit:string;
  baseline:number|null;target:number|null;
  trackingType?:"QUALITATIVE"|"QUANTITATIVE"|"FREQUENCY"|"ACTION"|"BEHAVIORAL";
  frequencyTarget?:number|null;
  guidance?:string;visual?:"MEDITATION"|"SLEEP"|"ACTIVITY"|"SELF_CARE"|"RELATIONSHIPS"|"STUDIES"|"OTHER";
  startDate?:string|null;reviewDate?:string|null;
  status:"PROPOSED"|"ACTIVE"|"DECLINED"|"WITHDRAWN"|"COMPLETED";
  version:number;createdAt:string;acceptedAt:string|null;observations:CareGoalObservation[];
};


export type Invitation = {
  recipientName?: string | null;
  updatedAt: string;
  patientId: string | null;
  id: string;
  email: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "CANCELED";
  expiresAt: string;
  createdAt: string;
};

export type Subscription = {
  id: string;
  current_checkout_id: string | null;
  plan_code: string;
  plan_name: string;
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED" | "SUSPENDED" | "GUEST" | "BETA";
  trial_ends_at: string;
  current_period_start: string | null;
  current_period_end: string | null;
  billing_cycle: "MONTHLY" | "ANNUAL" | null;
  amount: number;
  currency: "BRL";
};

export type AccentTheme = "SAGE" | "TEAL" | "BLUE" | "PLUM" | "TERRACOTTA" | "NEUTRAL";
export type ProfessionalSpace = {
  spaceName: string | null;
  welcomeMessage: string | null;
  accentTheme: AccentTheme;
  accentHex?: string | null;
  customColorEnabled?: boolean;
  logoAvailable: boolean;
  slug: string | null;
  hostname: string | null;
  enabled: boolean;
  active: boolean;
  publicBio: string | null;
  guidance: string | null;
  registration: string | null;
  showCrp: boolean;
  showBio: boolean;
  siteUrl: string | null;
  schedulingUrl: string | null;
  whatsappUrl: string | null;
  instagramUrl: string | null;
};
export type PatientProfessionalSpace = {
  professionalName: string;
  spaceName: string;
  welcomeMessage: string | null;
  guidance: string | null;
  accentTheme: AccentTheme;
  accentHex?: string | null;
  customColorEnabled?: boolean;
  logoAvailable: boolean;
  hostname: string | null;
};

export type Entitlements = Record<string, boolean | number>;
