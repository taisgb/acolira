export type Invitation = { state: string; type?: "PATIENT" | "BETA"; email?: string; hasAccount?: boolean; senderName?: string | null };
export function invitationRole(invite: Invitation) { return invite.type === "BETA" ? "PSYCHOLOGIST" : "PATIENT"; }
export function invitationEntry(invite: Invitation) { return invite.hasAccount ? "login" : "register"; }
export function invitationMatches(invite: Invitation, user: { email: string; role: string }) {
  return Boolean(invite.email && user.email.toLowerCase() === invite.email.toLowerCase() && user.role === invitationRole(invite));
}
export const invitationMessages: Record<string, string> = {
  INVALID: "Não foi possível validar este convite. Confira o link recebido.",
  EXPIRED: "Este convite expirou. Solicite um novo convite.",
  CANCELED: "Este convite foi cancelado.",
  ACCEPTED: "Este convite já foi utilizado. Entre na sua conta.",
  BETA_ENDED: "Este programa Beta foi encerrado.",
  ROLE_MISMATCH: "O perfil desta conta não é compatível com o convite.",
  ACCOUNT_SUSPENDED: "Esta conta está indisponível. Procure o suporte.",
  EMAIL_MISMATCH: "Este convite foi enviado para outro endereço de e-mail.",
  UNAVAILABLE: "Este convite está indisponível.",
  TEMPORARY: "Não foi possível consultar o convite agora. Tente novamente.",
  RELATIONSHIP_ALREADY_ACTIVE: "Você já possui um vínculo ativo com esta pessoa.",
  PATIENT_LIMIT_REACHED: "Não foi possível concluir o vínculo. Entre em contato com quem enviou o convite.",
  BETA_CHANGE_NOT_ALLOWED: "Não é possível ativar Beta nesta conta. Procure o suporte.",
};
