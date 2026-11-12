/**
 * Corpo da criação de registro emocional, montado uma única vez na autoria e reaproveitado nos reenvios idempotentes.
 * O fuso do aparelho é capturado aqui; quando indisponível o campo não é enviado.
 */
export function newRecordBody<T extends object>(base: T, deps: { newId: () => string; now: () => Date; deviceTimeZone: () => string | null }) {
  const timeZone = deps.deviceTimeZone();
  return { clientGeneratedId: deps.newId(), ...base, occurredAt: deps.now().toISOString(), ...(timeZone ? { timeZone } : {}) };
}
