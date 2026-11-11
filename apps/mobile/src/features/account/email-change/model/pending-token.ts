// Token de confirmação da troca de e-mail: SOMENTE em memória (nunca em armazenamento do aparelho,
// nunca em parâmetros de rota, nunca em log). Perde-se ao encerrar o app; a pessoa reabre o link.
import { emailChangeTokenFromUrl } from "@/lib/links";

let pending: string | null = null;
let settled: string | null = null; // último token já usado/cancelado: evita reprocessar a URL inicial antiga
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function getPendingEmailChangeToken() { return pending; }
export function subscribePendingEmailChangeToken(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setPendingEmailChangeToken(token: string) {
  if (token === settled || token === pending) return false;
  pending = token;
  notify();
  return true;
}
export function clearPendingEmailChangeToken() {
  if (pending) settled = pending;
  pending = null;
  notify();
}
/** Lê uma URL recebida; retorna true se havia um token válido ainda não encerrado. */
export function acceptEmailChangeUrl(url: string | null | undefined) {
  const token = emailChangeTokenFromUrl(url);
  if (!token) return false;
  setPendingEmailChangeToken(token);
  return pending === token;
}
