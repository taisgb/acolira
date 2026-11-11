/** Estados de recurso condicionado ao plano. A restrição real continua no backend. */
export type FeatureAccess = "available" | "not-included" | "error";

export const PLAN_NOTICES = {
  assignActivity: "A indicação de atividades faz parte de planos com Biblioteca Terapêutica.",
  personalization: "A personalização do espaço faz parte de planos com Espaço Profissional.",
} as const;

/** Rota existente da tela de assinatura da psicóloga. */
export const BILLING_ROUTE = "/(psychologist)/account/billing";

/**
 * `entitlements` nulo/indefinido = não foi possível consultar (erro de rede ou resposta inválida);
 * nunca deve ser lido como "plano sem o recurso".
 */
export function featureAccess(entitlements: Record<string, unknown> | null | undefined, key: string): FeatureAccess {
  if (!entitlements || typeof entitlements !== "object") return "error";
  return entitlements[key] === true ? "available" : "not-included";
}

/** Personalização: o tema já traz `canPersonalize` verificado; não depende de comparar cores. */
export function personalizationAccess(canPersonalize: boolean): Exclude<FeatureAccess, "error"> {
  return canPersonalize ? "available" : "not-included";
}
