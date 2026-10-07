export type User = {
  id: string;
  displayName: string;
  email: string;
  role: "PATIENT" | "PSYCHOLOGIST" | "ADMIN";
  emailVerified: boolean;
};
export type Emotion = {
  id: string;
  name: string;
  code: string;
  variants: { id: string; name: string }[];
};
export type RecordItem = {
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
  id: string;
  email: string;
  status: string;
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
  logoAvailable: boolean;
  hostname: string;
  siteUrl: string | null;
  schedulingUrl: string | null;
  whatsappUrl: string | null;
  instagramUrl: string | null;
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
export type Analytics = {
  window: {
    from: string;
    to: string;
    historyComplete: boolean;
    periodComplete: boolean;
  };
  summary: {
    dataStatus: string;
    recordCount: number;
    daysWithRecords: number;
    meanIntensity: number | null;
    frequencies: {
      emotionId: string;
      name: string;
      count: number;
      percentage: number;
      meanIntensity: number | null;
    }[];
  };
  variability?: { status: string; intensityStandardDeviation: number | null };
  comparison?: {
    status: string;
    recordCountDelta: number | null;
    meanIntensityDelta: number | null;
  };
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
  rules: { firstAssignmentInstruction: boolean; requiresGuidance: boolean; phases: string[]; artifact: boolean };
  assignmentFields: { key: string; required: boolean; field: ToolField }[];
  defaults: Record<string, unknown>;
  steps: ToolStep[];
};
export type ToolCatalogItem = { id: string; toolVersionId: string; definition: ToolDefinition };
export type ToolAssignment = {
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
