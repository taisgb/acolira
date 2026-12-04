import type { AttentionReason } from "@/lib/types";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => new Intl.DateTimeFormat("pt-BR", {day: "2-digit", month: "2-digit"}).format(new Date(iso));

/** Texto descritivo e objetivo; nunca interpreta clinicamente nem classifica a pessoa. */
export function attentionReasonText(reason: AttentionReason): {title: string; detail: string} {
  switch (reason.code) {
    case "HIGH_INTENSITY":
      return {
        title: `Intensidade ${reason.intensity} de 5 em ${reason.emotionName.toLocaleLowerCase("pt-BR")}`,
        detail: `${plural(reason.count, "registro", "registros")} nos últimos ${reason.windowDays} dias · mais recente em ${day(reason.occurredAt)}`,
      };
    case "EMOTION_RECURRENCE":
      return {
        title: `${reason.emotionName} em ${reason.distinctDays} dias diferentes`,
        detail: `Nos últimos ${reason.windowDays} dias`,
      };
    case "INACTIVE":
      return {title: `Sem registros há ${plural(reason.daysSince, "dia", "dias")}`, detail: `Último registro em ${day(reason.lastRecordAt)}`};
    case "NEVER_RECORDED":
      return {title: "Ainda sem registros", detail: `Vinculado há ${plural(reason.linkedDays, "dia", "dias")}`};
  }
}
