/** Dias restantes antes de o áudio ser removido; o aviso antecipado começa 7 dias antes. */
export const AUDIO_EXPIRY_WARNING_DAYS = 7;

export function audioRetentionNotice(expiresAt: string | null | undefined, now = Date.now()) {
  if (!expiresAt) return null;
  const msLeft = new Date(expiresAt).getTime() - now;
  const days = Math.ceil(msLeft / 86_400_000);
  const text = days <= 0 ? "Expira hoje" : days === 1 ? "Expira amanhã" : `Expira em ${days} dias`;
  return { text, soon: days <= AUDIO_EXPIRY_WARNING_DAYS };
}
