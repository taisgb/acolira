import { api, ApiError } from "@/lib/api";

export type ProfessionalNotice = {
  id: string;
  kind: "LINK_ACCEPTED" | "ACTIVITY_COMPLETED" | "GOAL_CHECKIN";
  message: string;
  createdAt: string;
  readAt: string | null;
};

export type ProfessionalNoticePage = {
  items: ProfessionalNotice[];
  next: { before: string; beforeId: string } | null;
};

export type UnreadStatus = { count: number; complete: boolean };

/** A API retorna contagem exata, sincronizada e restrita à profissional autenticada. */
export async function fetchUnreadStatus(): Promise<UnreadStatus> {
  const result = await api<{ count: number }>("/me/updates/unread-count");
  if (!Number.isSafeInteger(result.count) || result.count < 0) {
    throw new Error("INVALID_UNREAD_COUNT");
  }
  return { count: result.count, complete: true };
}

export type EmotionUpdate = {
  id: string;
  recordId: string;
  patientId: string;
  patientName: string;
  emotionName: string;
  createdAt: string;
  occurredAt: string;
  readAt: string | null;
};
export type EmotionUpdatePage = {
  items: EmotionUpdate[];
  next: { before: string; beforeId: string } | null;
};

/** Usar no badge vermelho; nunca representar uma contagem parcial como exata. */
export function unreadBadgeText(status: UnreadStatus | null): string | null {
  if (!status) return null;
  if (status.complete && status.count === 0) return null;
  if (!status.complete && status.count === 0) return "•";
  if (!status.complete || status.count > 99) return `${Math.min(99, status.count)}+`;
  return String(status.count);
}

export type SessionUpdate = { id:string; itemId:string; patientId:string; patientName:string; type:"TEXT"|"AUDIO"; createdAt:string; authoredAt:string; readAt:string|null };
export type SessionUpdatePage = { items:SessionUpdate[]; next:{before:string;beforeId:string}|null };

/** Durante implantação parcial, esta fonte não pode bloquear o feed autorizado. */
export async function fetchSessionUpdates(): Promise<SessionUpdatePage | null> {
  try {
    return await api<SessionUpdatePage>("/me/session-updates");
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
    return null;
  }
}
