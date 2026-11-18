/**
 * Aviso de compartilhamento de "Para falar na próxima sessão".
 * Regra de produto: tudo o que o paciente registra aqui (texto e áudio) é compartilhado com a
 * psicóloga vinculada; não são anotações privadas. Sem vínculo confirmado, nunca afirmar privacidade.
 */
export type SharingStatus = "loading" | "active" | "none" | "error";

const FALLBACK_RECIPIENT = "quem acompanha você em terapia";
const NEUTRAL = "Estes registros são compartilhados com a psicóloga vinculada à sua conta.";

export function sharingNotice(status: SharingStatus, professionalName?: string | null): string {
  const name = professionalName?.trim() || FALLBACK_RECIPIENT;
  if (status === "active") return `O que você registrar aqui (texto e áudio) fica disponível para ${name} enquanto o vínculo estiver ativo e o histórico autorizado. Não são anotações privadas.`;
  if (status === "none") return "Quando você tiver vínculo com uma psicóloga, ela poderá ver estes registros, conforme o histórico que você autorizar. Não são anotações privadas.";
  // loading e error: não afirmar nada além da regra geral.
  return NEUTRAL;
}

/** Lembrete curto no momento de criar. */
export function composerReminder(kind: "TEXT" | "AUDIO", status: SharingStatus, professionalName?: string | null): string {
  const what = kind === "TEXT" ? "Este texto" : "Este áudio";
  if (status === "active") {
    const name = professionalName?.trim() || FALLBACK_RECIPIENT;
    return `${what} ficará disponível para ${name} enquanto o vínculo estiver ativo e o histórico autorizado. Não é uma anotação privada.`;
  }
  if (status === "none") return `${what} poderá ser visto pela psicóloga que você vincular, conforme o histórico autorizado. Não é uma anotação privada.`;
  return `${what} é compartilhado com a psicóloga vinculada à sua conta. Não é uma anotação privada.`;
}
