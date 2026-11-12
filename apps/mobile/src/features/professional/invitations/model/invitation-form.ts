export type InvitationForm = { firstName: string; lastName: string; email: string };
export type InvitationFormErrors = Partial<Record<keyof InvitationForm, string>>;

export function validateInvitationForm(form: InvitationForm) {
  const value = { firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim().toLowerCase() };
  const errors: InvitationFormErrors = {};
  for (const field of ["firstName", "lastName"] as const) {
    if (!value[field]) errors[field] = field === "firstName" ? "Informe o nome." : "Informe o sobrenome.";
    else if (value[field].length > 100 || /[\u0000-\u001f\u007f]/.test(value[field])) errors[field] = "Confira este campo.";
  }
  if (`${value.firstName} ${value.lastName}`.length > 100) errors.lastName = "Use até 100 caracteres no nome e sobrenome juntos.";
  if (value.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) errors.email = "Informe um e-mail válido.";
  return { value, errors, valid: Object.keys(errors).length === 0 };
}

const invitationMessages: Record<string, string> = {
  INVITATION_ALREADY_PENDING: "Já existe um convite pendente para este e-mail. Aguarde o aceite ou cancele o convite antes de enviar outro.",
  RELATIONSHIP_ALREADY_ACTIVE: "Este paciente já possui um vínculo ativo com você. Consulte a lista de pacientes.",
  PATIENT_LIMIT_REACHED: "Você atingiu o limite de pacientes do seu plano. Consulte seu plano antes de enviar outro convite.",
  SUBSCRIPTION_INACTIVE: "Sua assinatura não está ativa para enviar convites. Consulte seu plano e assinatura.",
  EMAIL_NOT_VERIFIED: "Confirme o e-mail da sua conta profissional antes de enviar convites.",
  AUTHENTICATION_REQUIRED: "Sua sessão terminou. Entre novamente para enviar o convite.",
  AUTHENTICATION_FAILED: "Não foi possível autenticar sua sessão. Entre novamente.",
  ACCESS_DENIED: "Sua conta não possui permissão para enviar convites.",
  FEATURE_NOT_AVAILABLE: "O envio de convites não está disponível para sua conta.",
  RATE_LIMITED: "Você fez muitas tentativas de envio. Aguarde alguns minutos antes de tentar novamente.",
  NETWORK_TIMEOUT: "A API demorou para responder. O envio não foi confirmado. Confira a lista de convites antes de tentar novamente.",
  NETWORK_UNAVAILABLE: "Não foi possível conectar à API. Verifique sua conexão e tente novamente.",
  INTERNAL_ERROR: "A API encontrou um erro interno ao enviar o convite (INTERNAL_ERROR). Tente novamente mais tarde.",
  API_UNAVAILABLE: "O serviço de convites está indisponível. Tente novamente mais tarde (API_UNAVAILABLE).",
  CARE_UNAVAILABLE: "O serviço de acompanhamento está indisponível. Tente novamente mais tarde (CARE_UNAVAILABLE).",
  RESOURCE_NOT_FOUND: "O convite ou recurso solicitado não está mais disponível (RESOURCE_NOT_FOUND). Atualize a lista.",
  PAYLOAD_TOO_LARGE: "Os dados do convite ultrapassam o tamanho permitido (PAYLOAD_TOO_LARGE).",
  INVITATION_INVALID_EMAIL: "O e-mail do paciente foi recusado pela API. Confira o endereço informado.",
  INVITATION_FIRST_NAME_REQUIRED: "Informe o nome do paciente.",
  INVITATION_LAST_NAME_REQUIRED: "Informe o sobrenome do paciente.",
  INVITATION_INVALID_FIRST_NAME: "O nome do paciente foi recusado pela API. Confira o campo Nome.",
  INVITATION_INVALID_LAST_NAME: "O sobrenome do paciente foi recusado pela API. Confira o campo Sobrenome.",
  INVITATION_NAME_TOO_LONG: "Nome e sobrenome devem ter até 100 caracteres no total.",
  INVITATION_INVALID_REQUEST: "A API não aceitou o formato da solicitação de convite (INVITATION_INVALID_REQUEST).",
  VALIDATION_ERROR: "A API recusou a solicitação de convite (VALIDATION_ERROR). Verifique se o servidor está atualizado para receber nome, sobrenome e e-mail.",
};

export function invitationError(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (typeof code === "string") {
    if (Object.prototype.hasOwnProperty.call(invitationMessages, code)) return invitationMessages[code]!;
    // Unknown public codes remain identifiable without exposing arbitrary server messages.
    return /^[A-Z][A-Z0-9_]{0,79}$/.test(code)
      ? `Não foi possível concluir o envio. Código retornado pela API: ${code}.`
      : "Não foi possível concluir o envio. A API retornou uma resposta de erro não reconhecida.";
  }
  return error instanceof Error ? error.message : "Não foi possível enviar o convite. Tente novamente.";
}
