export type User = {
  id: string;
  displayName: string;
  email: string;
  role: "PATIENT" | "PSYCHOLOGIST" | "ADMIN";
  emailVerified: boolean;
  timeZone?: string | null;
  timeZoneSource?: "DEVICE" | "MANUAL" | null;
};

export type FeedbackCategory = "BUG" | "CONFUSING" | "SUGGESTION" | "POSITIVE" | "OTHER";
export type FeedbackStatus = "NEW" | "REVIEWING" | "PLANNED" | "RESOLVED" | "REJECTED";
export type FeedbackCreated = {
  id: string;
  status: "NEW";
  createdAt: string;
};
export type ProductFeedbackItem = {
  id: string;
  userRole: "PATIENT" | "PSYCHOLOGIST";
  category: FeedbackCategory;
  hasMessage: boolean;
  route: string | null;
  clientVersion: string | null;
  contactAllowed: boolean;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  /** Calculated date on which the free text WOULD be removed (simulation only; nothing is removed). */
  purgeDueAt: string | null;
};

export type FeedbackRetentionRule = "RESOLVED_90D" | "NEW_180D" | "NOT_SUBJECT";
export type FeedbackRetentionByRule = { RESOLVED_90D: number; NEW_180D: number };
export type FeedbackRetentionSimulation = {
  simulation: true;
  summary: {
    referenceAt: string;
    resolvedDays: number;
    newDays: number;
    totalWithMessage: number;
    notSubject: number;
    wouldPurgeNow: number;
    wouldPurgeNowByRule: FeedbackRetentionByRule;
    dueNext30Days: number;
    dueNext30DaysByRule: FeedbackRetentionByRule;
  };
  items: {
    id: string;
    status: FeedbackStatus;
    category: FeedbackCategory;
    rule: FeedbackRetentionRule;
    purgeDueAt: string | null;
    wouldPurgeNow: boolean;
  }[];
};

export type ProductFeedbackRevealReasonCode =
  | "AUTHOR_SUPPORT"
  | "BUG_INVESTIGATION"
  | "SECURITY_OR_ABUSE"
  | "DATA_SUBJECT_REQUEST"
  | "OTHER";

export type ProductFeedbackRevealRequest = {
  reasonCode: ProductFeedbackRevealReasonCode;
  justification?: string;
};

export type ProductFeedbackReveal = {
  id: string;
  userId: string;
  message: string;
  revealedAt: string;
};

export type Emotion = {
  isActive?: boolean;
  id: string;
  name: string;
  code: string;
  variants: { id: string; name: string; isActive?: boolean }[];
};
export type RecordItem = {
  contextTags?:string[];contextAnalysisAllowed?:boolean;
  id: string;
  emotionId: string;
  emotionVariantId: string | null;
  intensity: number;
  context: string | null;
  occurredAt: string;
  version: number;
};
export type SessionItem = {
  id: string;
  type: "TEXT" | "AUDIO";
  content: string | null;
  durationSeconds: number | null;
  authoredAt: string;
  version: number;
  discussedAt?: string | null;
};
export type Patient = {
  id: string;
  displayName: string;
  relationshipId: string;
};
export type Relationship = {
  id: string;
  status: string;
  startedAt: string;
  historyAccessFrom: string;
};
export type Invitation = {
  updatedAt: string;
  patientId: string | null;
  id: string;
  suggestedPatientName: string | null;
  email: string;
  status: string;
  expiresAt: string;
  createdAt: string;
};
export type Plan = {
  id: string;
  code: string;
  name: string;
  patient_limit: number;
  features: Record<string, boolean>;
  prices: { id: string; amount: number; billingCycle: string }[];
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
export type PublicProfessionalSpace = {
  professionalName: string;
  spaceName: string;
  welcomeMessage: string | null;
  publicBio: string | null;
  registration: string | null;
  accentTheme: AccentTheme;
  accentHex?: string | null;
  customColorEnabled?: boolean;
  logoAvailable: boolean;
  hostname: string;
  siteUrl: string | null;
  schedulingUrl: string | null;
  whatsappUrl: string | null;
  instagramUrl: string | null;
};

export type ProfessionalOverview = {
  patientCount: number;
  pendingInvitationCount: number;
  recordCount24Hours: number;
  assignedToolCount: number;
  recordCount30Days: number;
  patients: {id: string; displayName: string; lastRecordedAt: string | null; recordsThisWeek: number}[];
  daily: {date: string; recordCount: number; meanIntensity: number | null}[];
  timeZone?: string;
  recent: {id: string; patientId: string; patientName: string; emotionName: string; emotionCode: string; intensity: number; occurredAt: string}[];
};

export type AttentionReason =
  | {code: "NEVER_RECORDED"; linkedDays: number}
  | {code: "INACTIVE"; daysSince: number; lastRecordAt: string}
  | {code: "EMOTION_RECURRENCE"; emotionCode: string; emotionName: string; distinctDays: number; windowDays: number}
  | {code: "HIGH_INTENSITY"; emotionCode: string; emotionName: string; intensity: number; count: number; occurredAt: string; windowDays: number};

export type ProfessionalAttention = {
  total: number;
  items: {patientId: string; displayName: string; reasons: AttentionReason[]; referenceAt: string | null}[];
};

export type Subscription = {
  id?: string;
  plan_name: string;
  plan_code: string;
  status: string;
  trial_ends_at: string;
  current_period_start?: string | null;
  current_period_end: string | null;
  current_checkout_id: string | null;
  billing_cycle?: "MONTHLY" | "ANNUAL" | null;
  amount?: number;
  currency?: "BRL";
};
export type AnalyticsQuality = { recordCount:number; completeAccessibleDays:number; daysWithRecords:number; coveragePercentage:number|null; daysWithoutRecords:string[]; partialDays:number; minimumRecords:number; minimumDays:number; sufficientForPatterns:boolean };
export type AnalyticsDaily = { date:string; coverage:string; recordCount:number; meanIntensity:number|null };
export type AnalyticsFrequency = { emotionId:string; code:string|null; name:string|null; count:number; percentage:number; meanIntensity:number|null;medianIntensity?:number|null;minIntensity?:number|null;maxIntensity?:number|null };
export type Analytics = {
 patientId:string; relationshipId:string; interpretation:"DESCRIPTIVE_ONLY";
 window:{from:string;to:string;timezone:string;days:number;effectiveFrom:string|null;historyComplete:boolean;periodComplete:boolean};
 summary:{dataStatus:"HAS_RECORDS"|"INSUFFICIENT_DATA";recordCount:number;daysWithRecords:number;meanIntensity:number|null;lastRecordedAt:string|null;frequencies:AnalyticsFrequency[]};
 daily:AnalyticsDaily[]; quality:AnalyticsQuality; emotionDays?:{date:string;emotionId:string;name:string|null;recordCount:number;medianIntensity:number|null}[];contextCounts?:{tag:string;recordCount:number}[];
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
export type ToolPredicate = { source: "answer" | "config" | "session"; key: string; op: "eq" | "in" | "exists" | "missing"; value?: string | boolean | string[] };
export type ToolStep = {
  condition: { all: ToolPredicate[] } | null;
  id: string;
  key: string;
  type: string;
  title: string;
  description: string;
  required: boolean;
  order: number;
  config: {
    answer: ToolField | null;
    phase?: "MAIN" | "PLAN" | "REVIEW" | "CREATE" | "USE";
    timerSeconds?: number[];
    repeatBy?: string;
    sourceKeys?: string[];
    [key: string]: unknown;
  };
};
export type ToolDefinition = {
  code: string;
  name: string;
  slug: string;
  version: string;
  category: "SELF_GUIDED" | "THERAPEUTIC";
  usageLevel: "SELF_GUIDED" | "CLINICIAN_ASSIGNED" | "CLINICIAN_SUPERVISED";
  estimatedDuration: string;
  description: string;
  approaches: string[];
  goals: string[];
  topics: string[];
  rules: { firstAssignmentInstruction: boolean; requiresGuidance: boolean; requiresContentReview?: boolean; phases: string[]; artifact: boolean };
  assignmentFields: { key: string; required: boolean; field: ToolField }[];
  defaults: Record<string, unknown>;
  steps: ToolStep[];
};
export type ToolCatalogItem = { id: string; toolVersionId: string; definition: ToolDefinition };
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

export type PatientOverview = Pick<Analytics,"patientId"|"relationshipId"|"interpretation"|"window"> & {summary:Pick<Analytics["summary"],"dataStatus"|"recordCount"|"lastRecordedAt"> & {frequencies:Pick<AnalyticsFrequency,"emotionId"|"code"|"name"|"count"|"percentage">[]};daily:Omit<AnalyticsDaily,"meanIntensity">[]};
