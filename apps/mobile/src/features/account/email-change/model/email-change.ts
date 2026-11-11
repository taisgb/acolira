// Regras puras da troca de e-mail (paciente e psicóloga) (sem I/O, testáveis em node:test).
export type EmailChangeForm = { currentEmail: string; newEmail: string; password: string };
export type EmailChangeErrors = Partial<Record<"newEmail" | "password", string>>;

export function validateEmailChange(form: EmailChangeForm) {
  const newEmail = form.newEmail.trim().toLowerCase();
  const errors: EmailChangeErrors = {};
  if (!newEmail) errors.newEmail = "Informe o novo e-mail.";
  else if (newEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) errors.newEmail = "Informe um e-mail válido.";
  else if (newEmail === form.currentEmail.trim().toLowerCase()) errors.newEmail = "O novo e-mail precisa ser diferente do atual.";
  if (!form.password) errors.password = "Informe sua senha atual.";
  else if (form.password.length > 128) errors.password = "Confira sua senha atual.";
  return { value: { newEmail }, errors, valid: Object.keys(errors).length === 0 };
}

export const emailChangeSuccessMessage =
  "Se o endereço puder ser usado, enviamos um link de confirmação para ele. O link vale por 30 minutos. Seu e-mail atual continua valendo até você confirmar.";
export const emailChangeSuccessDetails = [
  "Ao confirmar, você precisará entrar novamente em todos os dispositivos, usando o novo e-mail.",
  "O endereço antigo recebe um aviso sobre esta solicitação.",
];

export type EmailChangeFailure = "password" | "rate-limit" | "session" | "offline" | "unavailable" | "invalid" | "generic";

/** Mapeia a falha da API para uma mensagem. 403 não é fluxo normal: vira "unavailable". */
export function describeEmailChangeFailure(error: { status?: number; code?: string } | null | undefined): { kind: EmailChangeFailure; message: string } {
  const status = error?.status ?? -1;
  const code = error?.code ?? "";
  if (status === 401 && code === "INVALID_CREDENTIALS") return { kind: "password", message: "A senha atual não confere. Tente novamente." };
  if (status === 401) return { kind: "session", message: "Sua sessão terminou. Entre novamente para continuar." };
  if (status === 429 || code === "RATE_LIMITED") return { kind: "rate-limit", message: "Muitas tentativas. Aguarde um pouco antes de solicitar novamente." };
  if (status === 0 || code === "NETWORK_UNAVAILABLE" || code === "NETWORK_TIMEOUT") return { kind: "offline", message: "Não foi possível conectar ao Acolira. Verifique sua conexão e tente novamente." };
  if (status === 403) return { kind: "unavailable", message: "A alteração de e-mail não está disponível para sua conta no momento." };
  if (status === 400) return { kind: "invalid", message: "Confira o e-mail e a senha informados." };
  return { kind: "generic", message: "Não foi possível enviar a solicitação. Tente novamente em instantes." };
}
