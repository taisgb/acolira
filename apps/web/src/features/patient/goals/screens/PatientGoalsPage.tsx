"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientGoalsPage.module.css";
import { useState } from "react";
import {
  ArrowLeft, ArrowRight, CalendarCheck2, CalendarDays, Check,
  CheckCircle2, ChevronRight, Circle, Clock3,
  HeartHandshake, Info, ListChecks, Minus, ShieldCheck, Target, X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { CareGoal, CareGoalObservation } from "@/lib/types";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { useResource } from "@/shared/hooks/useResource";
import { GoalDailyCheckin, isCheckinGoal } from "@/features/goals/components/GoalDailyCheckin";
import { GoalEvolution } from "@/features/goals/components/GoalEvolution";
import { GoalVisualIcon } from "@/features/goals/model/goal-visuals";

type View = "today" | "active" | "history";
type Outcome = "DONE" | "PARTIAL" | "NOT_DONE" | "NO_OPPORTUNITY";
type Checkin = Extract<CareGoalObservation, { kind: "CHECKIN" }>;
type Entry = { goal: CareGoal; observation: CareGoalObservation; time: number };
const WEEK_DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const HISTORY_PAGE_SIZE = 8;
const DETAIL_PAGE_SIZE = 6;
const STATUS: Record<CareGoal["status"], string> = {
  PROPOSED: "Aguardando sua decisão", ACTIVE: "Em acompanhamento",
  COMPLETED: "Concluída", WITHDRAWN: "Compartilhamento retirado", DECLINED: "Recusada",
};
const OUTCOME: Record<Outcome, string> = {
  DONE: "Consegui", PARTIAL: "Parcialmente", NOT_DONE: "Não consegui",
  NO_OPPORTUNITY: "Sem oportunidade",
};

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function weekDays(today = new Date()): string[] {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return WEEK_DAYS.map((_, index) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + index);
    return localDate(day);
  });
}
function checkins(goal: CareGoal): Checkin[] {
  return goal.observations.filter((item): item is Checkin => "kind" in item && item.kind === "CHECKIN");
}
function recordedToday(goal: CareGoal, today: string): boolean {
  if (!isCheckinGoal(goal)) return false;
  const records = checkins(goal);
  return records.some(item => item.date === today) ||
    (goal.trackingType === "ACTION" && records.some(item => item.outcome === "DONE"));
}
function goalType(goal: CareGoal): string {
  switch (goal.trackingType) {
    case "FREQUENCY": return `${goal.frequencyTarget ?? "—"} dias por semana`;
    case "ACTION": return "Ação pontual";
    case "BEHAVIORAL": return "Prática comportamental";
    case "QUALITATIVE": return "Registro de experiência";
    default: return goal.unit || "Meta quantitativa";
  }
}
function progress(goal: CareGoal, days: string[]): { current: number; total: number; text: string } | null {
  if (goal.trackingType === "FREQUENCY" && goal.frequencyTarget) {
    const completedDays = new Set(checkins(goal).filter(c => c.outcome === "DONE" && days.includes(c.date)).map(c => c.date));
    return { current: completedDays.size, total: goal.frequencyTarget, text: "dias nesta semana" };
  }
  // Metas quantitativas legadas em dias passam a utilizar os check-ins por data.
  if (isCheckinGoal(goal) && goal.trackingType !== "ACTION" && goal.trackingType !== "BEHAVIORAL"
      && goal.target !== null && goal.target >= 1 && goal.target <= 7) {
    const completedDays = new Set(checkins(goal).filter(c => c.outcome === "DONE" && days.includes(c.date)).map(c => c.date));
    return { current: completedDays.size, total: goal.target, text: "dias nesta semana" };
  }
  return null;
}
function observationValue(observation: CareGoalObservation, unit?: string) {
  if ("kind" in observation && observation.kind === "CHECKIN") return OUTCOME[observation.outcome];
  if ("kind" in observation && observation.kind === "QUALITATIVE") {
    return observation.outcome === "PRACTICED" ? "Consegui praticar" :
      observation.outcome === "DIFFICULT" ? "Tive dificuldades" : "Não consegui hoje";
  }
  return `${observation.value} ${unit ?? ""}`.trim();
}
function formattedDate(value: string) {
  const date = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(date) : value;
}
function entryTime(observation: CareGoalObservation) {
  return "kind" in observation && observation.kind === "CHECKIN"
    ? new Date(`${observation.date}T12:00:00`).getTime()
    : new Date(observation.createdAt).getTime();
}
function WeekStrip({ goal, days, compact = false }: { goal: CareGoal; days: string[]; compact?: boolean }) {
  const byDate = new Map(checkins(goal).map(item => [item.date, item]));
  const today = localDate(new Date());
  return (
    <div className={withStyles(viewStyles, `pgx-week ${compact ? "pgx-week--compact" : ""}`)} role="group" aria-label={`Semana de ${goal.title}`}>
      {days.map((day, index) => {
        const record = byDate.get(day);
        const outcome = record?.outcome;
        const label = record ? OUTCOME[record.outcome] : "Sem registro";
        return (
          <div className={withStyles(viewStyles, "pgx-week-day")} key={day} data-today={day === today ? "true" : undefined}>
            <span className={withStyles(viewStyles, "pgx-week-name")}>{WEEK_DAYS[index]}</span>
            <span className={withStyles(viewStyles, "pgx-week-dot")} data-outcome={outcome ?? "EMPTY"} role="img" aria-label={`${WEEK_DAYS[index]} ${formattedDate(day)}: ${label}`} title={`${formattedDate(day)} · ${label}`}>
              {outcome === "DONE" ? <Check size={14} strokeWidth={3} /> :
                outcome === "PARTIAL" ? <Minus size={14} strokeWidth={3} /> :
                outcome === "NOT_DONE" ? <X size={14} strokeWidth={2.5} /> :
                outcome === "NO_OPPORTUNITY" ? <Clock3 size={13} /> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}
function GoalGlyph({ goal }: { goal: CareGoal }) {
  return <GoalVisualIcon visual={goal.visual} size={22} badgeSize={49} className={withStyles(viewStyles, "pgx-goal-glyph")} />;
}
function PageNav({ page, total, pageSize, onChange }: { page: number; total: number; pageSize: number; onChange(page: number): void }) {
  const count = Math.max(1, Math.ceil(total / pageSize));
  if (count < 2) return null;
  return <nav className={withStyles(viewStyles, "pgx-pagination")} aria-label="Navegação dos registros">
    <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</button>
    <span>Página {page} de {count}</span>
    <button type="button" disabled={page >= count} onClick={() => onChange(page + 1)}>Próxima <ChevronRight size={15} /></button>
  </nav>;
}
function QuantitativeForm({ goal, onSave, busy }: { goal: CareGoal; onSave(value: unknown): Promise<void>; busy: boolean }) {
  return <form className={withStyles(viewStyles, "pgx-record-form")} onSubmit={event => {
    event.preventDefault();
    const value = Number(new FormData(event.currentTarget).get("value"));
    if (Number.isFinite(value)) void onSave({ value });
  }}>
    <label>Quanto você realizou? <span>{goal.unit}</span>
      <input type="number" name="value" step="any" min={-1000000} max={1000000} required />
    </label>
    <button className={withStyles(viewStyles, "pgx-primary")} type="submit" disabled={busy}>{busy ? "Salvando…" : "Registrar valor"}</button>
  </form>;
}
function QualitativeForm({ onSave, busy }: { onSave(value: unknown): Promise<void>; busy: boolean }) {
  const [outcome, setOutcome] = useState<"PRACTICED" | "DIFFICULT" | "NOT_TODAY" | null>(null);
  const [note, setNote] = useState("");
  return <form className={withStyles(viewStyles, "pgx-record-form")} onSubmit={event => {
    event.preventDefault();
    if (outcome) void onSave({ kind: "QUALITATIVE", outcome, note: note.trim() || null });
  }}>
    <fieldset>
      <legend>Como foi praticar esta meta?</legend>
      <div className={withStyles(viewStyles, "pgx-answer-grid")}>
        {([
          ["PRACTICED", "Consegui praticar"],
          ["DIFFICULT", "Tive dificuldades"],
          ["NOT_TODAY", "Não consegui hoje"],
        ] as const).map(([value, label]) => <label key={value} className={withStyles(viewStyles, "pgx-answer")}>
          <input type="radio" name="outcome" checked={outcome === value} onChange={() => setOutcome(value)} disabled={busy}/>
          {label}
        </label>)}
      </div>
    </fieldset>
    {outcome && <label>Reflexão (opcional)
      <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={3} placeholder="Como foi para você?" />
    </label>}
    <button className={withStyles(viewStyles, "pgx-primary")} type="submit" disabled={!outcome || busy}>{busy ? "Salvando…" : "Salvar experiência"}</button>
  </form>;
}

/** Página exclusiva do paciente: nenhuma mudança nos componentes da psicóloga/PDF. */
export function PatientGoalsPage() {
  const resource = useResource<CareGoal[]>("/care-goals");
  const [view, setView] = useState<View>("today");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [detailPage, setDetailPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const goals = resource.data ?? [];
  const days = weekDays();
  const today = localDate(new Date());
  const selected = selectedId ? goals.find(goal => goal.id === selectedId) : null;
  const pending = goals.filter(goal => goal.status === "PROPOSED");
  const active = goals.filter(goal => goal.status === "ACTIVE");
  const allEntries: Entry[] = goals.flatMap(goal => goal.observations.map(observation => ({ goal, observation, time: entryTime(observation) })))
    .sort((a, b) => b.time - a.time);
  const thisWeek = allEntries.filter(entry => {
    const day = "kind" in entry.observation && entry.observation.kind === "CHECKIN"
      ? entry.observation.date : localDate(new Date(entry.observation.createdAt));
    return days.includes(day);
  }).length;
  const due = active.filter(goal => isCheckinGoal(goal) && !recordedToday(goal, today));
  const recorded = active.filter(goal => isCheckinGoal(goal) && recordedToday(goal, today));
  const otherActive = active.filter(goal => !isCheckinGoal(goal));
  const archived = goals.filter(goal => ["COMPLETED", "WITHDRAWN", "DECLINED"].includes(goal.status));

  function openGoal(goal: CareGoal) { setSelectedId(goal.id); setDetailPage(1); setError(""); }
  function back() { setSelectedId(null); setError(""); }
  async function mutate(path: string, method: "POST" | "PATCH", body: unknown) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api(path, method, body);
      resource.reload();
    } catch (cause) {
      setError(ErrorText(cause));
    } finally { setBusy(false); }
  }
  async function updateStatus(goal: CareGoal, status: "ACTIVE" | "DECLINED" | "WITHDRAWN") {
    if (status === "WITHDRAWN" && typeof window !== "undefined" &&
      !window.confirm("Retirar o compartilhamento desta meta com sua psicóloga? Os registros não serão apagados.")) return;
    await mutate(`/care-goals/${goal.id}`, "PATCH", { status, expectedVersion: goal.version });
  }
  const viewNames: Record<View, string> = { today: "Hoje", active: "Em acompanhamento", history: "Histórico" };
  const historyPageCount = Math.max(1, Math.ceil(allEntries.length / HISTORY_PAGE_SIZE));
  const historyPage = Math.min(page, historyPageCount);
  const detailEntries = selected ? selected.observations.map(observation => ({ goal: selected, observation, time: entryTime(observation) })).sort((a,b) => b.time - a.time) : [];
  const detailPageCount = Math.max(1, Math.ceil(detailEntries.length / DETAIL_PAGE_SIZE));
  const safeDetailPage = Math.min(detailPage, detailPageCount);

  const recordList = (entries: Entry[]) => <div className={withStyles(viewStyles, "pgx-history-list")}>
    {entries.map(({goal, observation}) => <article className={withStyles(viewStyles, "pgx-history-item")} key={`${goal.id}-${observation.id}`}>
      <GoalVisualIcon visual={goal.visual} size={18} badgeSize={34} className={withStyles(viewStyles, "pgx-history-mark")} />
      <div className={withStyles(viewStyles, "pgx-history-copy")}>
        <strong>{observationValue(observation, goal.unit)}</strong>
        <span>{goal.title} · {formattedDate("kind" in observation && observation.kind === "CHECKIN" ? observation.date : observation.createdAt)}</span>
        {"kind" in observation && observation.note && <p>{observation.note}</p>}
      </div>
      <button type="button" className={withStyles(viewStyles, "pgx-link-icon")} aria-label={`Abrir meta ${goal.title}`} onClick={() => openGoal(goal)}><ChevronRight size={19}/></button>
    </article>)}
  </div>;

  return <section className={withStyles(viewStyles, "patient-goals-page pgx")} aria-label="Minhas metas">
    <header className={withStyles(viewStyles, "pgx-hero")}>
      <div>
        <span className={withStyles(viewStyles, "pgx-eyebrow")}>Seu acompanhamento</span>
        <h1>{selected ? selected.title : "Minhas metas"}</h1>
        <p>{selected ? "Acompanhe seus registros e pratique no seu ritmo." : "Pequenos passos também fazem parte do seu processo."}</p>
      </div>
      <span className={withStyles(viewStyles, "pgx-hero-icon")} aria-hidden="true"><Target size={29} strokeWidth={1.65}/></span>
    </header>

    {error && <Message error>{error}</Message>}
    {resource.loading ? <div className={withStyles(viewStyles, "pgx-state")} role="status">Carregando suas metas…</div> :
     resource.error ? <div className={withStyles(viewStyles, "pgx-state")} role="alert"><strong>Não foi possível carregar suas metas.</strong><p>{resource.error}</p><button type="button" onClick={resource.reload}>Tentar novamente</button></div> :
     selected ? <>
      <button type="button" className={withStyles(viewStyles, "pgx-back")} onClick={back}><ArrowLeft size={17}/> Voltar para minhas metas</button>
      <div className={withStyles(viewStyles, "pgx-detail-grid")}>
        <div className={withStyles(viewStyles, "pgx-detail-main")}>
          <article className={withStyles(viewStyles, "pgx-surface pgx-detail-intro")}>
            <div className={withStyles(viewStyles, "pgx-goal-title-row")}><GoalGlyph goal={selected}/><div><span className={withStyles(viewStyles, `pgx-status pgx-status--${selected.status.toLowerCase()}`)}>{STATUS[selected.status]}</span><h2>{selected.title}</h2><p>{selected.measurement} · {goalType(selected)}</p></div></div>
            {selected.guidance && <div className={withStyles(viewStyles, "pgx-guidance")}><Info size={18}/><p><strong>Orientações da psicóloga</strong>{selected.guidance}</p></div>}
            {progress(selected, days) && <div className={withStyles(viewStyles, "pgx-detail-progress")}>
              <div><strong>{progress(selected, days)!.current} de {progress(selected, days)!.total}</strong><span>{progress(selected, days)!.text}</span></div>
              <div className={withStyles(viewStyles, "pgx-bar")} role="progressbar" aria-label="Dias de prática registrados nesta semana" aria-valuemin={0} aria-valuemax={progress(selected, days)!.total} aria-valuenow={Math.min(progress(selected, days)!.current, progress(selected, days)!.total)}><span style={{width:`${Math.min(100,100*progress(selected, days)!.current/progress(selected, days)!.total)}%`}}/></div>
              {(!isCheckinGoal(selected) || selected.status !== "ACTIVE") && <WeekStrip goal={selected} days={days}/>}
            </div>}
          </article>
          {selected.status === "PROPOSED" && <article className={withStyles(viewStyles, "pgx-surface pgx-action-panel")}>
            <span className={withStyles(viewStyles, "pgx-eyebrow")}>Nova proposta</span><h2>Esta meta foi proposta para você</h2>
            <p>Ao aceitar, você poderá registrar seu acompanhamento e compartilhar os valores com sua psicóloga.</p>
            <div className={withStyles(viewStyles, "pgx-actions")}><button type="button" className={withStyles(viewStyles, "pgx-primary")} disabled={busy} onClick={() => void updateStatus(selected,"ACTIVE")}>Aceitar e compartilhar</button><button type="button" className={withStyles(viewStyles, "pgx-secondary")} disabled={busy} onClick={() => void updateStatus(selected,"DECLINED")}>Recusar</button></div>
          </article>}
          {selected.status === "ACTIVE" && <article className={withStyles(viewStyles, "pgx-surface pgx-action-panel")}>
            {isCheckinGoal(selected) ? <GoalDailyCheckin key={selected.id} goal={selected} disabled={busy} afterSave={resource.reload}/> : <>
              <span className={withStyles(viewStyles, "pgx-eyebrow")}>Seu registro</span><h2>Como foi sua experiência?</h2>
              {selected.trackingType === "QUALITATIVE" ? <QualitativeForm busy={busy} onSave={body=>mutate(`/care-goals/${selected.id}/observations`,"POST",body)} /> :
              <QuantitativeForm goal={selected} busy={busy} onSave={body=>mutate(`/care-goals/${selected.id}/observations`,"POST",body)} />}
            </>}
          </article>}
          {selected.status !== "ACTIVE" && selected.status !== "PROPOSED" && <div className={withStyles(viewStyles, "pgx-state pgx-state--small")}><CheckCircle2 size={19}/><span>Esta meta está {STATUS[selected.status].toLowerCase()}. Seus registros anteriores permanecem disponíveis para consulta.</span></div>}
        </div>
        <aside className={withStyles(viewStyles, "pgx-detail-aside")}>
          <GoalEvolution goal={selected}/>
          <div className={withStyles(viewStyles, "pgx-surface pgx-side-panel")}><div className={withStyles(viewStyles, "pgx-side-heading")}><CalendarDays size={19}/><h2>Histórico desta meta</h2></div>
            {detailEntries.length ? <>{recordList(detailEntries.slice((safeDetailPage-1)*DETAIL_PAGE_SIZE,safeDetailPage*DETAIL_PAGE_SIZE))}<PageNav page={safeDetailPage} total={detailEntries.length} pageSize={DETAIL_PAGE_SIZE} onChange={setDetailPage}/></> : <p className={withStyles(viewStyles, "pgx-empty-copy")}>Ainda não há registros para esta meta.</p>}
          </div>
          {(selected.status === "ACTIVE" || selected.status === "COMPLETED") && <div className={withStyles(viewStyles, "pgx-surface pgx-privacy")}><div className={withStyles(viewStyles, "pgx-side-heading")}><ShieldCheck size={19}/><h2>Privacidade</h2></div><p>Você controla o compartilhamento dos registros desta meta com sua psicóloga.</p><button type="button" disabled={busy} onClick={() => void updateStatus(selected,"WITHDRAWN")}>Retirar compartilhamento</button></div>}
        </aside>
      </div>
     </> : <>
      {goals.length === 0 ? <div className={withStyles(viewStyles, "pgx-state pgx-state--empty")}><Target size={28}/><h2>Nenhuma meta por enquanto</h2><p>Quando sua psicóloga propuser uma meta, ela aparecerá aqui para você analisar.</p></div> : <>
        <div className={withStyles(viewStyles, "pgx-stats")} aria-label="Resumo das suas metas">
          <div className={withStyles(viewStyles, "pgx-stat")}><span className={withStyles(viewStyles, "pgx-stat-icon")}><Target size={20}/></span><strong>{active.length}</strong><span>Em acompanhamento</span></div>
          <div className={withStyles(viewStyles, "pgx-stat")}><span className={withStyles(viewStyles, "pgx-stat-icon")}><CalendarCheck2 size={20}/></span><strong>{due.length}</strong><span>Check-ins disponíveis hoje</span></div>
          <div className={withStyles(viewStyles, "pgx-stat")}><span className={withStyles(viewStyles, "pgx-stat-icon")}><ListChecks size={20}/></span><strong>{thisWeek}</strong><span>Registros nesta semana</span></div>
        </div>
        <nav className={withStyles(viewStyles, "pgx-tabs")} aria-label="Seções de metas">
          {(["today","active","history"] as View[]).map(tab => <button type="button" key={tab} className={withStyles(viewStyles, view===tab?"is-active":"")} aria-pressed={view===tab} onClick={()=>{setView(tab);setPage(1)}}>
            {tab==="today"?<CalendarCheck2 size={17}/>:tab==="active"?<Target size={17}/>:<Clock3 size={17}/>} {viewNames[tab]}
          </button>)}
        </nav>
        {view === "today" && <div className={withStyles(viewStyles, "pgx-section-layout")}>
          <div className={withStyles(viewStyles, "pgx-main-column")}>
            {pending.length > 0 && <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><span className={withStyles(viewStyles, "pgx-eyebrow")}>Aguardando você</span><h2>Novas propostas <span className={withStyles(viewStyles, "pgx-count")}>{pending.length}</span></h2></div></div>
              <div className={withStyles(viewStyles, "pgx-card-list")}>{pending.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)} badge="Analisar proposta" />)}</div></section>}
            <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><span className={withStyles(viewStyles, "pgx-eyebrow")}>Seu dia</span><h2>Para registrar hoje</h2><p>Escolha uma meta e faça seu check-in.</p></div></div>
              {due.length ? <div className={withStyles(viewStyles, "pgx-card-list")}>{due.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)} badge="Registrar hoje" />)}</div> : <div className={withStyles(viewStyles, "pgx-empty-inline")}><CheckCircle2 size={20}/><p>Não há check-ins diários pendentes no momento.</p></div>}</section>
            {otherActive.length>0 && <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><h2>Outros registros</h2><p>Metas que podem ser acompanhadas no seu ritmo.</p></div></div><div className={withStyles(viewStyles, "pgx-card-list")}>{otherActive.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)} />)}</div></section>}
            {recorded.length>0 && <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><h2>Com registro disponível</h2><p>Confira os check-ins já realizados ou as ações concluídas.</p></div></div><div className={withStyles(viewStyles, "pgx-card-list")}>{recorded.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)} badge="Ver registro" />)}</div></section>}
          </div>
          <aside className={withStyles(viewStyles, "pgx-aside-column")}><div className={withStyles(viewStyles, "pgx-surface pgx-help")}><div className={withStyles(viewStyles, "pgx-side-heading")}><HeartHandshake size={20}/><h2>No seu ritmo</h2></div><p>O acompanhamento não precisa ser perfeito. Dias difíceis e tentativas também fazem parte da sua experiência.</p><div className={withStyles(viewStyles, "pgx-help-note")}><Info size={17}/><span>Um dia sem registro não significa que a meta não foi cumprida.</span></div></div></aside>
        </div>}
        {view === "active" && <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><span className={withStyles(viewStyles, "pgx-eyebrow")}>Seu progresso</span><h2>Em acompanhamento <span className={withStyles(viewStyles, "pgx-count")}>{active.length}</span></h2><p>Acesse os detalhes de cada meta para ver registros e evolução.</p></div></div>
          {active.length ? <div className={withStyles(viewStyles, "pgx-active-grid")}>{active.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)} detailed />)}</div> : <div className={withStyles(viewStyles, "pgx-empty-inline")}><Circle size={18}/><p>Você ainda não tem metas em acompanhamento.</p></div>}</section>}
        {view === "history" && <section className={withStyles(viewStyles, "pgx-section")}><div className={withStyles(viewStyles, "pgx-section-heading")}><div><span className={withStyles(viewStyles, "pgx-eyebrow")}>Seus registros</span><h2>Histórico de acompanhamento</h2><p>Registros anteriores organizados por data, sem uma lista interminável.</p></div></div>
          <div className={withStyles(viewStyles, "pgx-surface pgx-history-surface")}>{allEntries.length ? <>{recordList(allEntries.slice((historyPage-1)*HISTORY_PAGE_SIZE, historyPage*HISTORY_PAGE_SIZE))}<PageNav page={historyPage} total={allEntries.length} pageSize={HISTORY_PAGE_SIZE} onChange={setPage}/></> : <div className={withStyles(viewStyles, "pgx-empty-inline")}><Clock3 size={20}/><p>Ainda não há registros no histórico.</p></div>}</div>
          {archived.length>0 && <div className={withStyles(viewStyles, "pgx-archive")}><h3>Metas encerradas ou não aceitas</h3><div className={withStyles(viewStyles, "pgx-card-list")}>{archived.map(goal=><GoalRow key={goal.id} goal={goal} days={days} onOpen={()=>openGoal(goal)}/>)}</div></div>}
        </section>}
      </>}
     </>}
  </section>;
}

function GoalRow({goal,days,onOpen,badge,detailed=false}: {goal:CareGoal;days:string[];onOpen():void;badge?:string;detailed?:boolean}) {
  const current = progress(goal,days);
  const doneToday = recordedToday(goal,localDate(new Date()));
  const latest = goal.observations.reduce<CareGoalObservation|null>((previous,item)=>!previous || entryTime(item)>entryTime(previous)?item:previous,null);
  return <article className={withStyles(viewStyles, `pgx-goal-card ${detailed?"pgx-goal-card--detailed":""}`)}>
    <div className={withStyles(viewStyles, "pgx-goal-card-top")}><GoalGlyph goal={goal}/><div className={withStyles(viewStyles, "pgx-goal-copy")}><strong>{goal.title}</strong><p>{goal.measurement} · {goalType(goal)}</p></div>
      <button type="button" className={withStyles(viewStyles, "pgx-open")} onClick={onOpen} aria-label={`Abrir ${goal.title}`}><ChevronRight size={21}/></button></div>
    {current ? <div className={withStyles(viewStyles, "pgx-mini-progress")}><div><strong>{current.current} de {current.total} dias</strong><span>nesta semana</span></div><div className={withStyles(viewStyles, "pgx-bar")} role="progressbar" aria-label={`Dias concluídos para ${goal.title}`} aria-valuemin={0} aria-valuemax={current.total} aria-valuenow={Math.min(current.current,current.total)}><span style={{width:`${Math.min(100,current.current/current.total*100)}%`}}/></div></div> : null}
    {detailed && isCheckinGoal(goal) && <WeekStrip goal={goal} days={days} compact />}
    {!current && detailed && latest && <p className={withStyles(viewStyles, "pgx-latest")}>Último registro: {observationValue(latest,goal.unit)}</p>}
    <div className={withStyles(viewStyles, "pgx-goal-card-footer")}><span className={withStyles(viewStyles, `pgx-status pgx-status--${goal.status.toLowerCase()}`)}>{badge ?? (goal.status==="ACTIVE" && doneToday?(goal.trackingType==="ACTION" && !checkins(goal).some(item=>item.date===localDate(new Date())) ? "Ação concluída" : "Registrado hoje"):STATUS[goal.status])}</span><button type="button" onClick={onOpen}>{badge === "Registrar hoje" ? "Fazer check-in" : "Ver detalhes"}<ArrowRight size={16}/></button></div>
  </article>;
}
