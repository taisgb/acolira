/**
 * Tentativa de criação de registro emocional. Tudo que entra no envio idempotente (inclusive o fuso do aparelho)
 * é capturado no momento da autoria e guardado junto com a tentativa; reenvios usam exatamente os mesmos valores.
 */
export type RecordAttempt = {
  fingerprint: string;
  clientGeneratedId: string;
  operationId: string;
  occurredAt: string;
  /** Fuso IANA do aparelho na autoria; null quando indisponível (o campo então não é enviado). */
  timeZone: string | null;
};

export function resolveRecordAttempt(
  current: RecordAttempt | null,
  fingerprint: string,
  deps: { newId: () => string; now: () => Date; deviceTimeZone: () => string | null },
): RecordAttempt {
  if (current && current.fingerprint === fingerprint) return current;
  return { fingerprint, clientGeneratedId: deps.newId(), operationId: deps.newId(), occurredAt: deps.now().toISOString(), timeZone: deps.deviceTimeZone() };
}

export function recordRequestBody<T extends object>(attempt: RecordAttempt, base: T) {
  const { clientGeneratedId, operationId, occurredAt, timeZone } = attempt;
  return { clientGeneratedId, operationId, ...base, occurredAt, ...(timeZone ? { timeZone } : {}) };
}
