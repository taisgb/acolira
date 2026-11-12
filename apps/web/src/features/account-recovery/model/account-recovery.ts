// Lógica pura da recuperação de conta encerrada. O token vem somente do fragmento da URL (nunca de query,
// storage ou log) e só é enviado no corpo do POST de confirmação.
export const ACCOUNT_RECOVERY_PATH = "/recuperar-conta";
export const RECOVERY_PASSWORD_MIN = 12;
export const RECOVERY_PASSWORD_MAX = 128;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type RecoveryFragment =
  | { state: "none" }
  | { state: "invalid" }
  | { state: "token"; token: string };

/** `none`: sem código (mostra o pedido); `invalid`: código presente, mas malformado; `token`: pronto para confirmar. */
export function readRecoveryFragment(hash: string): RecoveryFragment {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!params.has("token")) return { state: "none" };
  const token = params.get("token") ?? "";
  return TOKEN_PATTERN.test(token) ? { state: "token", token } : { state: "invalid" };
}

export type ConfirmMode = "current" | "new";
export type ConfirmInput = { mode: ConfirmMode; currentPassword: string; newPassword: string; confirmation: string };
export type ConfirmBody = { token: string; currentPassword: string } | { token: string; newPassword: string };

/** Espelha a política do cadastro e da troca de senha (12 a 128 caracteres). */
export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < RECOVERY_PASSWORD_MIN) return "Use pelo menos 12 caracteres.";
  if (password.length > RECOVERY_PASSWORD_MAX) return "Use no máximo 128 caracteres.";
  if (password !== confirmation) return "As senhas não coincidem. Confira e tente novamente.";
  return null;
}

/** Exatamente um dos dois campos de senha é enviado, conforme a escolha da pessoa. */
export function buildConfirmBody(token: string, input: ConfirmInput): { ok: true; body: ConfirmBody } | { ok: false; error: string } {
  if (input.mode === "current") {
    if (!input.currentPassword) return { ok: false, error: "Informe sua senha atual." };
    if (input.currentPassword.length > RECOVERY_PASSWORD_MAX) return { ok: false, error: "Não foi possível confirmar essa senha. Confira e tente novamente." };
    return { ok: true, body: { token, currentPassword: input.currentPassword } };
  }
  const error = validateNewPassword(input.newPassword, input.confirmation);
  return error ? { ok: false, error } : { ok: true, body: { token, newPassword: input.newPassword } };
}

export type RecoveryOutcome = "invalid" | "rate-limited" | "offline" | "unavailable" | "check-fields";
type Failure = { code?: string; status?: number } | null | undefined;

/** `status` ausente indica falha antes de haver resposta (rede). */
export function describeRecoveryFailure(error: unknown): RecoveryOutcome {
  const failure = error as Failure;
  if (!failure || typeof failure !== "object" || typeof failure.status !== "number") return "offline";
  if (failure.status === 429 || failure.code === "RATE_LIMITED") return "rate-limited";
  if (failure.code === "INVALID_ACCOUNT_RECOVERY") return "invalid";
  if (failure.code === "VALIDATION_ERROR") return "check-fields";
  return "unavailable";
}

export const recoveryMessages: Record<RecoveryOutcome, string> = {
  invalid: "Não foi possível recuperar a conta. Confira a senha informada. Se o link expirou ou já foi usado, solicite um novo.",
  "rate-limited": "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.",
  offline: "Sem conexão com o Acolira. Verifique sua internet e tente novamente.",
  unavailable: "O Acolira não está disponível agora. Tente novamente em instantes.",
  "check-fields": "Confira os campos informados e tente novamente.",
};

/** Mesma mensagem para qualquer e-mail: a resposta não revela se há conta a recuperar. */
export const REQUEST_NEUTRAL_MESSAGE =
  "Se houver uma conta encerrada que ainda possa ser recuperada, enviaremos um link para este e-mail. O link vale por 30 minutos e só pode ser usado uma vez.";
