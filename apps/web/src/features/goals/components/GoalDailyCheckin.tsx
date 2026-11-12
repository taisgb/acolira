"use client";

import { useRef, useState, type FormEvent } from "react";
import { Check, Minus, X } from "lucide-react";
import type { CareGoal } from "@/lib/types";
import { api } from "@/lib/api";
import styles from "@/features/goals/components/goal-daily-checkin.module.css";

type Outcome = "DONE" | "PARTIAL" | "NOT_DONE" | "NO_OPPORTUNITY";
type NewOutcome = Exclude<Outcome, "NO_OPPORTUNITY">;

const outcomes: ReadonlyArray<{ id: NewOutcome; label: string; Icon: typeof Check }> = [
  { id: "DONE", label: "Consegui", Icon: Check },
  { id: "PARTIAL", label: "Parcialmente", Icon: Minus },
  { id: "NOT_DONE", label: "Não consegui", Icon: X },
];
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"] as const;
const outcomeNames: Record<Outcome, string> = {
  DONE: "Consegui",
  PARTIAL: "Parcialmente",
  NOT_DONE: "Não consegui",
  NO_OPPORTUNITY: "Sem oportunidade",
};
const unitIsDays = (unit: string) => /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(unit.trim());
const localISO = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function weekDates(): string[] {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return WEEKDAYS.map((_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return localISO(day);
  });
}

export function isCheckinGoal(goal: CareGoal): boolean {
  return ["FREQUENCY", "ACTION", "BEHAVIORAL"].includes(goal.trackingType ?? "") ||
    ((goal.trackingType ?? "QUANTITATIVE") === "QUANTITATIVE" &&
      unitIsDays(goal.unit) && goal.target != null && goal.target >= 1 && goal.target <= 7);
}

function Week({ goal }: { goal: CareGoal }) {
  const days = weekDates();
  const today = localISO(new Date());
  const checkins = goal.observations.filter((item) => "kind" in item && item.kind === "CHECKIN");
  const byDate = new Map(checkins.map((item) => [item.date, item]));
  return (
    <div className={styles.week} aria-label="Registros desta semana, de segunda a domingo">
      {days.map((date, index) => {
        const record = byDate.get(date);
        const status = record?.outcome;
        const label = status ? outcomeNames[status] : "Sem registro";
        const symbol = status === "DONE" ? "✓" : status === "PARTIAL" ? "◐" :
          status === "NOT_DONE" ? "×" : status === "NO_OPPORTUNITY" ? "–" : "·";
        return (
          <span className={styles.day} key={date} title={`${date}: ${label}`}
            aria-label={`${WEEKDAYS[index]}, ${date}: ${label}`}>
            <span className={styles.dayName} aria-hidden="true">{WEEKDAYS[index]}</span>
            <span className={`${styles.dayMark} ${status === "DONE" ? styles.dayDone :
              status === "PARTIAL" ? styles.dayPartial : status === "NOT_DONE" ? styles.dayNotDone :
              status === "NO_OPPORTUNITY" ? styles.dayNoOpportunity : styles.dayMissing} ${date === today ? styles.dayToday : ""}`}
              aria-hidden="true">{symbol}</span>
          </span>
        );
      })}
    </div>
  );
}

export function GoalDailyCheckin({ goal, afterSave, disabled = false }: {
  goal: CareGoal;
  afterSave(): void;
  disabled?: boolean;
}) {
  const [answer, setAnswer] = useState<NewOutcome | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestPending = useRef(false);
  const dates = weekDates();
  const today = localISO(new Date());
  const checkins = goal.observations.filter((item) => "kind" in item && item.kind === "CHECKIN");
  const byDate = new Map(checkins.map((item) => [item.date, item]));
  const doneThisWeek = dates.filter((date) => byDate.get(date)?.outcome === "DONE").length;
  const target = goal.trackingType === "FREQUENCY" ? goal.frequencyTarget : null;
  const hasToday = byDate.has(today);
  // Indicações antigas podem conter um DONE mesmo com status ACTIVE;
  // na interface, não reabrir check-in da ação já realizada.
  const actionDone = goal.trackingType === "ACTION" && checkins.some((entry) => entry.outcome === "DONE");
  const showWeek = target !== null || unitIsDays(goal.unit);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answer || busy || disabled || hasToday || actionDone || requestPending.current) return;
    requestPending.current = true;
    setBusy(true);
    setError("");
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      await api(`/care-goals/${goal.id}/check-ins`, "POST", {
        date: today, timeZone, outcome: answer, note: note.trim() || null,
      });
      setAnswer(null);
      setNote("");
      afterSave();
    } catch {
      // Não expor resposta clínica nem detalhes da API no console.
      setError("Não foi possível registrar. Verifique sua conexão ou atualize a página.");
    } finally {
      requestPending.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={styles.root} onSubmit={(event) => void save(event)}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.eyebrow}>Seu acompanhamento</span>
          <strong className={styles.title}>Check-in de hoje</strong>
          <p className={styles.description}>Um registro breve sobre esta meta.</p>
        </div>
        <span className={styles.today}>Hoje</span>
      </div>
      {showWeek && (
        <div className={styles.weekSection}>
          <div className={styles.weekHeader}>
            <strong>{target !== null ? `${doneThisWeek} de ${target} dias nesta semana` :
              `${doneThisWeek} dia(s) com realização registrada`}</strong>
            <small>Segunda a domingo</small>
          </div>
          <Week goal={goal} />
        </div>
      )}
      {hasToday || actionDone ? (
        <p className={styles.completed} role="status">
          <Check size={16} aria-hidden="true" />
          {actionDone ? "Ação concluída. Os registros permanecem no histórico." : "Check-in registrado hoje."}
        </p>
      ) : (
        <>
          <fieldset className={styles.fieldset} disabled={busy || disabled}>
            <legend className={styles.question}>
              {goal.trackingType === "ACTION" ? "Como está essa ação?" :
                goal.trackingType === "BEHAVIORAL" ? "Como foi tentar praticar?" :
                "Você conseguiu realizar esta meta hoje?"}
            </legend>
            <div className={styles.options}>
              {outcomes.map(({ id, label, Icon }) => (
                <label key={id} className={`${styles.option} ${answer === id ? styles.selected : ""}`}>
                  <input type="radio" className={styles.radio} name={`goal-${goal.id}`}
                    value={id} checked={answer === id} onChange={() => { setAnswer(id); setError(""); }} />
                  <Icon className={styles.optionIcon} size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {answer && (
            <label className={styles.note}>
              <span>Quer adicionar uma reflexão? <span className={styles.optional}>(opcional)</span></span>
              <textarea rows={2} maxLength={500} value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Como foi para você?" />
            </label>
          )}
          <button className={styles.submit} type="submit" disabled={!answer || busy || disabled}>
            {busy ? "Salvando…" : "Salvar check-in"}
          </button>
        </>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.guidance}>Sem registro não significa que a meta não foi cumprida.</p>
    </form>
  );
}

/** Resumo semanal somente leitura. Não expõe controles de edição ao profissional. */
export function GoalWeeklyOverview({ goal }: { goal: CareGoal }) {
  const dates = weekDates();
  const entries = goal.observations.filter((item) => "kind" in item && item.kind === "CHECKIN");
  const byDate = new Map(entries.map((item) => [item.date, item]));
  const completed = dates.filter((date) => byDate.get(date)?.outcome === "DONE").length;
  const actionDone = goal.trackingType === "ACTION" && entries.some((entry) => entry.outcome === "DONE");
  return (
    <section className={`${styles.root} ${styles.overview}`} aria-label={`Acompanhamento semanal de ${goal.title}`}>
      <div className={styles.heading}>
        <span className={styles.eyebrow}>Acompanhamento semanal</span>
        <strong className={styles.title}>
          {actionDone ? "Ação concluída" : goal.trackingType === "FREQUENCY" ? `${completed} de ${goal.frequencyTarget} dias registrados como realizados` :
            `${completed} dia(s) com realização registrada`}
        </strong>
      </div>
      <Week goal={goal} />
      <p className={styles.guidance}>✓ Consegui · ◐ Parcialmente · × Não consegui · – Sem oportunidade · · Sem registro</p>
    </section>
  );
}
