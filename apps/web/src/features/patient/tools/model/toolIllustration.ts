/** Ilustrações não clínicas, com fallback para as demais ferramentas do catálogo. */
export function toolIllustration(label: string): string | null {
  const text = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (text.includes("pausa consciente")) return "/tool-illustrations/pausa_consciente.png";
  if (text.includes("escaneamento corporal")) return "/tool-illustrations/escaneamento_corporal.png";
  if (text.includes("pensamento automatico")) return "/tool-illustrations/registro_pensamento.png";
  if (text.includes("planejamento de acao")) return "/tool-illustrations/planejamento_acao.png";
  if (text.includes("ritual de relaxamento")) return "/tool-illustrations/ritual_relaxamento.png";
  if (text.includes("atencao plena")) return "/tool-illustrations/atencao_plena.png";
  if (text.includes("grounding") && (text.includes("5-4-3-2-1") || text.includes("54321"))) return "/tool-illustrations/grounding_54321.png";
  if (text.includes("respiracao guiada")) return "/tool-illustrations/respiracao_guiada.png";
  return null;
}
