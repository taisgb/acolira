/**
 * Textos da frequência semanal de metas (tipo FREQUENCY, 1 a 7 realizações por semana).
 * Regra real do backend: no máximo um check-in por data; por isso cada realização
 * corresponde a um dia diferente. Não existe modalidade "check-in semanal".
 */
export function timesPerWeek(target: number): string {
  return `${target} ${target === 1 ? "vez" : "vezes"} por semana`;
}

/** "N de X nesta semana" (progresso). */
export function weeklyProgress(done: number, target: number): string {
  return `${done} de ${target} nesta semana`;
}

/** Variante para leitores de tela. */
export function weeklyProgressSpoken(done: number, target: number): string {
  return `${done} de ${target} ${target === 1 ? "vez" : "vezes"} nesta semana`;
}
