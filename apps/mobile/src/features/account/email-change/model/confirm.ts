// Regras puras da confirmação da troca de e-mail (sem I/O, testáveis em node:test).
export type EmailChangeConfirmFailure = "invalid" | "session" | "rate-limit" | "offline" | "generic";

export const emailChangeInvalidLinkMessage = "Este link não é válido ou expirou. Solicite a troca novamente.";
export const emailChangeConfirmIntro =
  "O novo endereço passará a ser o seu e-mail de acesso ao Acolira.";
export const emailChangeConfirmDetails = [
  "Por segurança, todas as sessões serão encerradas, inclusive neste aparelho.",
  "Depois será preciso entrar novamente, usando o novo e-mail.",
];
export const emailChangeConfirmedMessage = "E-mail alterado. Entre novamente usando o novo e-mail.";
export const emailChangeBrowserHint = "Se preferir, abra o link recebido por e-mail no navegador.";

/** 400 é genérico de propósito: não distingue token inválido, expirado ou de outra conta. */
export function describeEmailChangeConfirmFailure(error: { status?: number; code?: string } | null | undefined): { kind: EmailChangeConfirmFailure; message: string; keepToken: boolean } {
  const status = error?.status ?? -1;
  const code = error?.code ?? "";
  if (status === 401) return { kind: "session", message: "Sua sessão terminou. Entre novamente para continuar.", keepToken: true };
  if (status === 429 || code === "RATE_LIMITED") return { kind: "rate-limit", message: "Muitas tentativas. Aguarde um pouco antes de tentar novamente.", keepToken: true };
  if (status === 0 || code === "NETWORK_UNAVAILABLE" || code === "NETWORK_TIMEOUT") return { kind: "offline", message: "Não foi possível conectar ao Acolira. Verifique sua conexão e tente novamente.", keepToken: true };
  if (status === 400 || status === 404 || status === 410 || status === 422) return { kind: "invalid", message: emailChangeInvalidLinkMessage, keepToken: false };
  return { kind: "generic", message: "Não foi possível confirmar agora. Tente novamente em instantes.", keepToken: true };
}
