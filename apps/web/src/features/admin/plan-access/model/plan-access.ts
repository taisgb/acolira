import { ApiError } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";

// Espelha apps/api/src/modules/admin/plan-access-contracts.ts. O backend (e o banco) continuam sendo a autoridade.
export type GrantReasonCode = "COMMERCIAL_AGREEMENT" | "COURTESY" | "SUPPORT" | "EVALUATION" | "ERROR_CORRECTION" | "OTHER";
export type GrantStatus = "ACTIVE" | "SCHEDULED" | "EXPIRED" | "REVOKED";

export const GRANT_REASONS: { code: GrantReasonCode; label: string }[] = [
  { code: "COMMERCIAL_AGREEMENT", label: "Acordo comercial" },
  { code: "COURTESY", label: "Cortesia" },
  { code: "SUPPORT", label: "Suporte" },
  { code: "EVALUATION", label: "Avaliação" },
  { code: "ERROR_CORRECTION", label: "Correção de erro" },
  { code: "OTHER", label: "Outro" },
];
export const reasonLabel = (code: string | null) => GRANT_REASONS.find((r) => r.code === code)?.label ?? code ?? "—";

export const MIN_JUSTIFICATION = 10;
export const MAX_JUSTIFICATION = 300;
export const DEFAULT_GRANT_DAYS = 30;
export const MAX_GRANT_DAYS = 90;
export const MAX_START_FUTURE_DAYS = 30;
export const START_PAST_TOLERANCE_MINUTES = 5;
export const MIN_LIMIT = 1;
export const MAX_LIMIT = 1000;
const DAY = 86_400_000;

export type GrantView = {
  id: string; planCode: string; planName: string; startsAt: string; endsAt: string; createdAt: string; createdBy: string;
  reasonCode: GrantReasonCode; justification: string; status: GrantStatus;
  revokedAt: string | null; revokedBy: string | null; revokeReasonCode: GrantReasonCode | null; revokeJustification: string | null;
};
export type LimitView = {
  id: string; limit: number; createdAt: string; createdBy: string; reasonCode: GrantReasonCode; justification: string; active: boolean;
  clearedAt: string | null; clearedBy: string | null; clearKind: "REPLACED" | "REMOVED" | null; clearReasonCode: GrantReasonCode | null; clearJustification: string | null;
};
export type PlanAccess = {
  psychologist: { id: string; displayName: string; status: "ACTIVE" | "BLOCKED"; emailVerified: boolean };
  subscription: {
    planCode: string; planName: string; planKind: "TRIAL" | "PAID" | "GUEST" | "BETA"; status: string; displayStatus: string;
    currentPeriodStart: string | null; currentPeriodEnd: string | null; billingCycle: "MONTHLY" | "ANNUAL" | null; amountCents: number; currency: "BRL"; validNow: boolean;
  } | null;
  payment: {
    subscriptionStatus: string | null; paidUntil: string | null; pendingCheckout: boolean;
    lastPayment: { status: "APPROVED" | "REJECTED" | "REVERSED"; amountCents: number; periodStart: string; periodEnd: string; receivedAt: string } | null;
  };
  program: { kind: "BETA" | "GUEST" | "NONE"; therapeuticLibraryBetaEnabled: boolean };
  trial: { startedAt: string | null; endsAt: string | null; active: boolean };
  currentGrant: GrantView | null;
  scheduledGrant: GrantView | null;
  patientLimit: { default: number | null; individual: number | null; effective: number | null; activeRelationships: number };
  effective: { hasAccess: boolean; features: string[] };
  history: { grants: GrantView[]; patientLimits: LimitView[] };
};
export type AdminPlan = { id: string; code: string; name: string; kind: "TRIAL" | "PAID" | "GUEST" | "BETA"; active: boolean; patient_limit: number };

/** Somente planos pagos e ativos podem ser concedidos (Convidado e BETA seguem separados). */
export const grantablePlans = (plans: AdminPlan[]) => plans.filter((p) => p.kind === "PAID" && p.active);

export function justificationError(value: string): string | null {
  const text = value.trim();
  if (!text) return "Informe a justificativa.";
  if (text.length < MIN_JUSTIFICATION) return `A justificativa precisa ter ao menos ${MIN_JUSTIFICATION} caracteres.`;
  if (text.length > MAX_JUSTIFICATION) return `A justificativa pode ter no máximo ${MAX_JUSTIFICATION} caracteres.`;
  if (/\p{Cc}/u.test(text) || text.includes("@") || /\d{8,}/.test(text) || /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(text))
    return "A justificativa não pode conter e-mail, telefone, documento nem dado clínico.";
  return null;
}

export type ReasonInput = { reasonCode: GrantReasonCode | ""; justification: string };
export type ReasonErrors = { reasonCode?: string; justification?: string };
export function reasonErrors(input: ReasonInput): ReasonErrors {
  const errors: ReasonErrors = {};
  if (!input.reasonCode) errors.reasonCode = "Selecione o motivo.";
  const justification = justificationError(input.justification);
  if (justification) errors.justification = justification;
  return errors;
}
export function buildReason(input: ReasonInput): { reasonCode: GrantReasonCode; justification: string } | null {
  if (Object.keys(reasonErrors(input)).length || !input.reasonCode) return null;
  return { reasonCode: input.reasonCode, justification: input.justification.trim() };
}

export type GrantFormInput = ReasonInput & {
  planId: string;
  /** Valor de datetime-local; null = inicio imediato (padrao do backend). */
  startsAt: string | null;
  /** Valor de datetime-local; null = 30 dias apos o inicio (padrao do backend). */
  endsAt: string | null;
};
export type GrantFormErrors = ReasonErrors & { planId?: string; startsAt?: string; endsAt?: string };
export type GrantRequest = { planId: string; startsAt?: string; endsAt?: string; reasonCode: GrantReasonCode; justification: string };

const parse = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
/** Valor para <input type="datetime-local"> no fuso do navegador. */
export function toLocalInput(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

/** Validacao local que espelha o backend: 90 dias no maximo, inicio entre -5 min e +30 dias, fim apos o inicio. */
export function buildGrantRequest(input: GrantFormInput, now: Date = new Date()): { ok: true; body: GrantRequest } | { ok: false; errors: GrantFormErrors } {
  const errors: GrantFormErrors = reasonErrors(input);
  if (!input.planId) errors.planId = "Selecione o plano a conceder.";
  let start = now;
  if (input.startsAt !== null) {
    const parsed = parse(input.startsAt);
    if (!parsed) errors.startsAt = "Informe um início válido.";
    else {
      start = parsed;
      if (parsed.getTime() < now.getTime() - START_PAST_TOLERANCE_MINUTES * 60_000) errors.startsAt = `O início não pode ser mais de ${START_PAST_TOLERANCE_MINUTES} minutos no passado.`;
      else if (parsed.getTime() > now.getTime() + MAX_START_FUTURE_DAYS * DAY) errors.startsAt = `O início pode ser agendado em até ${MAX_START_FUTURE_DAYS} dias.`;
    }
  }
  let end = new Date(start.getTime() + DEFAULT_GRANT_DAYS * DAY);
  if (input.endsAt !== null) {
    const parsed = parse(input.endsAt);
    if (!parsed) errors.endsAt = "Informe um fim válido.";
    else {
      end = parsed;
      if (parsed.getTime() <= start.getTime()) errors.endsAt = "O fim precisa ser depois do início.";
      else if (parsed.getTime() - start.getTime() > MAX_GRANT_DAYS * DAY) errors.endsAt = `A concessão pode durar no máximo ${MAX_GRANT_DAYS} dias. Para estender, crie uma renovação depois.`;
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const reason = buildReason(input)!;
  const body: GrantRequest = { planId: input.planId, ...reason };
  if (input.startsAt !== null) body.startsAt = start.toISOString();
  if (input.endsAt !== null) body.endsAt = end.toISOString();
  return { ok: true, body };
}

export function limitError(value: string): string | null {
  if (!/^\d+$/.test(value.trim())) return `Informe um número inteiro entre ${MIN_LIMIT} e ${MAX_LIMIT}.`;
  const n = Number(value);
  return n < MIN_LIMIT || n > MAX_LIMIT ? `O limite deve estar entre ${MIN_LIMIT} e ${MAX_LIMIT}.` : null;
}
/** Reduzir = novo limite menor que o limite efetivo atual (vinculos existentes nao sao encerrados). */
export const isLimitReduction = (next: number, effective: number | null) => effective !== null && next < effective;

export const PERMISSION_NOTICE = "Sua conta não tem a permissão de gestão de planos. Esta área está em modo somente leitura.";

/** Mensagens claras por codigo/status do backend. */
export function planAccessErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const byCode: Record<string, string> = {
      PLAN_GRANTS_REQUIRED: "Sua conta não tem a permissão de gestão de planos (PLAN_GRANTS). Nada foi alterado.",
      GRANT_OVERLAP: "Já existe uma concessão que se sobrepõe a este período. Para renovar, comece na data de término da concessão atual.",
      GRANT_NOT_ACTIVE: "Esta concessão já não está vigente. Atualize a página para ver a situação atual.",
      NO_INDIVIDUAL_LIMIT: "Esta profissional não tem limite personalizado para remover.",
      PLAN_NOT_GRANTABLE: "Este plano não pode ser concedido. Escolha um plano pago e ativo.",
      VALIDATION_ERROR: "Os dados não foram aceitos. Revise plano, datas (máximo de 90 dias), limite e justificativa.",
      RESOURCE_NOT_FOUND: "A profissional ou a concessão não foi encontrada. Atualize a página.",
      RATE_LIMITED: "Muitas tentativas. Aguarde um minuto e tente novamente.",
    };
    if (byCode[error.code]) return byCode[error.code]!;
    if (error.status === 403) return "Acesso negado. Confirme que sua sessão administrativa está com a verificação em duas etapas válida.";
    if (error.status === 400) return byCode.VALIDATION_ERROR!;
    if (error.status === 409) return "A situação desta conta mudou. Atualize a página e tente novamente.";
  }
  return ErrorText(error);
}
