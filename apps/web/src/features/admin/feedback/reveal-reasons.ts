import type { ProductFeedbackRevealReasonCode, ProductFeedbackRevealRequest } from "@/lib/types";

// Predefined reveal reasons (stable codes mirror the API contract; labels are UI-only).
export const REVEAL_REASONS = [
  { code: "AUTHOR_SUPPORT", label: "Suporte solicitado pelo autor" },
  { code: "BUG_INVESTIGATION", label: "Investigação de erro" },
  { code: "SECURITY_OR_ABUSE", label: "Segurança ou abuso" },
  { code: "DATA_SUBJECT_REQUEST", label: "Solicitação do titular (LGPD)" },
  { code: "OTHER", label: "Outro" },
] as const;

export type RevealReasonCode = ProductFeedbackRevealReasonCode;

export const MIN_JUSTIFICATION = 10;
export const MAX_JUSTIFICATION = 200;

export type RevealRequest = ProductFeedbackRevealRequest;

/** Mirrors the API contract: OTHER requires a justification; otherwise it is optional (10-200 after trim when sent). */
export function buildRevealRequest(code: RevealReasonCode | "", justification: string): RevealRequest | null {
  if (!code) return null;
  const text = justification.trim();
  if (text.length === 0) return code === "OTHER" ? null : { reasonCode: code };
  if (text.length < MIN_JUSTIFICATION || text.length > MAX_JUSTIFICATION) return null;
  return { reasonCode: code, justification: text };
}
