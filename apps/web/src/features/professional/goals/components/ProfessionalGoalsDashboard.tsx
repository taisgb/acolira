"use client";

import { useState, type ReactNode } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  Pencil,
  Plus,
  Target,
  X,
  Minus,
} from "lucide-react";
import type { CareGoal, CareGoalObservation } from "@/lib/types";
import { GoalEvolution } from "@/features/goals/components/GoalEvolution";
import { frequencyTarget } from "@/features/goals/model/goal-weekly-trends";
import styles from "@/features/professional/goals/components/professional-goals-dashboard.module.css";
import { GoalVisualIcon } from "@/features/goals/model/goal-visuals";

type GoalStatus = CareGoal["status"];
type Checkin = Extract<CareGoalObservation, { kind: "CHECKIN" }>;

const labels: Record<GoalStatus, string> = {
  PROPOSED: "Aguardando aceite",
  ACTIVE: "Em acompanhamento",
  COMPLETED: "Concluída",
  DECLINED: "Recusada",
  WITHDRAWN: "Compartilhamento retirado",
};
const kinds: Record<NonNullable<CareGoal["trackingType"]>, string> = {
  ACTION: "Ação pontual",
  BEHAVIORAL: "Prática comportamental",
  FREQUENCY: "Frequência semanal",
  QUALITATIVE: "Qualitativa",
  QUANTITATIVE: "Quantitativa",
};
const daysOfWeek = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const outcomeLabels: Record<Checkin["outcome"], string> = {
  DONE: "Consegui",
  PARTIAL: "Parcialmente",
  NOT_DONE: "Não consegui",
  NO_OPPORTUNITY: "Sem oportunidade",
};

function localDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function atLocalNoon(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return localDay(date) === iso ? date : null;
}
function weekDays(reference: Date): string[] {
  const monday = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate(), 12);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return localDay(date);
  });
}
function goalCheckins(goal: CareGoal): Checkin[] {
  return goal.observations.filter((observation): observation is Checkin =>
    "kind" in observation && observation.kind === "CHECKIN",
  );
}
function latestCheckinDate(goal: CareGoal): string | null {
  const dates = goalCheckins(goal).map(record => record.date).sort();
  return dates.at(-1) ?? null;
}
function observationText(observation: CareGoalObservation, goal: CareGoal): string {
  if ("kind" in observation && observation.kind === "CHECKIN") return outcomeLabels[observation.outcome];
  if ("kind" in observation && observation.kind === "QUALITATIVE") {
    return observation.outcome === "PRACTICED" ? "Consegui praticar" : observation.outcome === "DIFFICULT" ? "Tive dificuldades" : "Não consegui hoje";
  }
  return `${observation.value} ${goal.unit ?? ""}`.trim();
}

export type ProfessionalGoalsDashboardProps = {
  goals: CareGoal[];
  loading: boolean;
  loadError: string;
  actionError: string;
  busy: boolean;
  onRetry(): void;
  onCreate(): void;
  onEdit(goal: CareGoal): void;
  onComplete(goal: CareGoal): void;
};

/** Somente renderização sobre metas já autorizadas pela API do perfil profissional. */
export function ProfessionalGoalsDashboard({
  goals, loading, loadError, actionError, busy, onRetry, onCreate, onEdit, onComplete,
}: ProfessionalGoalsDashboardProps) {
  const [filter, setFilter] = useState<"ALL" | "ACTIVE" | "PROPOSED" | "COMPLETED">("ALL");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const active = goals.filter(goal => goal.status === "ACTIVE").length;
  const proposed = goals.filter(goal => goal.status === "PROPOSED").length;
  const completed = goals.filter(goal => goal.status === "COMPLETED").length;
  const displayed = filter === "ALL" ? goals : goals.filter(goal => goal.status === filter);

  return <section className={styles.dashboard} aria-label="Gestão das metas do paciente">
    <header className={styles.header}>
      <span className={styles.headerIcon} aria-hidden="true"><Target size={25} strokeWidth={1.8} /></span>
      <div className={styles.intro}>
        <h2>Metas de acompanhamento</h2>
        <p>Proponha objetivos e acompanhe os registros que o paciente autorizou compartilhar.</p>
      </div>
      <button type="button" className={styles.primaryButton} disabled={busy} onClick={onCreate}><Plus size={17} /> Nova meta</button>
    </header>

    {actionError && <p className={styles.error} role="alert">{actionError}</p>}
    {loadError && <div className={styles.error} role="alert">Não foi possível carregar as metas. <button type="button" onClick={onRetry}>Tentar novamente</button></div>}
    {loading && <div className={styles.loading} role="status" aria-busy="true">Carregando metas…</div>}

    {!loading && !loadError && <>
      <div className={styles.metrics} aria-label="Resumo das metas">
        <Metric icon={<Target size={20}/>} count={goals.length} label="Total de metas" detail="Todas as propostas" />
        <Metric icon={<Clock3 size={20}/>} count={active} label="Em acompanhamento" detail="Metas em curso" />
        <Metric icon={<CalendarDays size={20}/>} count={proposed} label="Aguardando aceite" detail="Propostas enviadas" />
        <Metric icon={<CheckCircle2 size={20}/>} count={completed} label="Concluídas" detail="Metas finalizadas" />
      </div>
      {goals.length > 3 && <nav className={styles.filters} aria-label="Filtrar metas">
        {([
          ["ALL", "Todas"], ["ACTIVE", "Em acompanhamento"], ["PROPOSED", "Aguardando aceite"], ["COMPLETED", "Concluídas"],
        ] as const).map(([key, text]) => <button type="button" key={key} aria-pressed={filter === key}
          className={filter === key ? styles.filterActive : styles.filter} onClick={() => setFilter(key)}>{text}</button>)}
      </nav>}
      {displayed.length === 0 ? <div className={styles.empty}>
        <Target size={22} aria-hidden="true" />
        <div><strong>{goals.length ? "Nenhuma meta nesta categoria" : "Nenhuma meta cadastrada"}</strong>
          <p>{goals.length ? "Selecione outro filtro para consultar as demais metas." : "Crie uma proposta de meta para iniciar o acompanhamento."}</p></div>
      </div> : <div className={styles.list}>
        {displayed.map(goal => <GoalCard key={goal.id} goal={goal} busy={busy}
          confirming={confirmId === goal.id}
          onAskComplete={() => setConfirmId(goal.id)}
          onCancelComplete={() => setConfirmId(null)}
          onComplete={() => { setConfirmId(null); onComplete(goal); }}
          onEdit={() => onEdit(goal)}/>) }
      </div>}
    </>}
  </section>;
}
function Metric({ icon, count, label, detail }: { icon: ReactNode; count: number; label: string; detail: string }) {
  return <div className={styles.metric}><span className={styles.metricIcon} aria-hidden="true">{icon}</span>
    <div><strong className={styles.metricCount}>{count}</strong><span className={styles.metricLabel}>{label}</span><small>{detail}</small></div></div>;
}

function GoalCard({ goal, busy, confirming, onAskComplete, onCancelComplete, onComplete, onEdit }: {
  goal: CareGoal; busy: boolean; confirming: boolean;
  onAskComplete(): void; onCancelComplete(): void; onComplete(): void; onEdit(): void;
}) {
  const [historyPage, setHistoryPage] = useState(1);
  const [evolutionOpen, setEvolutionOpen] = useState(false);
  const checkins = goalCheckins(goal);
  const latest = latestCheckinDate(goal);
  const reference = goal.status === "COMPLETED" && latest ? atLocalNoon(latest) ?? new Date() : new Date();
  const week = weekDays(reference);
  // A map de datas evita contagem dupla em registros legados.
  const byDay = new Map(checkins.map(record => [record.date, record]));
  const done = week.filter(date => byDay.get(date)?.outcome === "DONE").length;
  const target = frequencyTarget(goal);
  const checkinGoal = checkins.length > 0 || ["ACTION", "FREQUENCY", "BEHAVIORAL"].includes(goal.trackingType ?? "") || target !== null;
  const observations = [...goal.observations].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const totalPages = Math.max(1, Math.ceil(observations.length / 8));
  const page = Math.min(historyPage, totalPages);
  const countDone = new Set(checkins.filter(item => item.outcome === "DONE").map(item => item.date)).size;
  const canEdit = goal.status === "ACTIVE" || goal.status === "PROPOSED";
  const titleKind = kinds[goal.trackingType ?? "QUANTITATIVE"] ?? "Quantitativa";

  return <article className={styles.card} aria-label={`Meta: ${goal.title}`}>
    <div className={styles.cardTop}>
      <GoalVisualIcon visual={goal.visual} size={21} badgeSize={42} className={styles.goalIcon} />
      <div className={styles.goalTitleBlock}>
        <div className={styles.goalTitleLine}><h3>{goal.title}</h3>
          <span className={styles.status} data-status={goal.status}>{goal.status === "COMPLETED" && <Check size={13} aria-hidden="true"/>}{labels[goal.status]}</span>
        </div>
        <p className={styles.goalMeta}>{goal.measurement ? `${goal.measurement} · ` : ""}{titleKind}{goal.trackingType === "FREQUENCY" && goal.frequencyTarget ? ` · ${goal.frequencyTarget} ${goal.frequencyTarget === 1 ? "dia" : "dias"}/semana` : ""}</p>
      </div>
      {canEdit && <button type="button" className={styles.outlineButton} disabled={busy} onClick={onEdit}><Pencil size={14} /> Editar</button>}
    </div>
    {goal.guidance && <p className={styles.guidance}><Info size={15} aria-hidden="true"/><span><strong>Orientações:</strong> {goal.guidance}</span></p>}

    {checkinGoal ? <div className={styles.weekPanel}>
      <div className={styles.weekBlock}>
        <div className={styles.weekLabel}><CalendarDays size={16} aria-hidden="true" /> Acompanhamento semanal
          {goal.status === "COMPLETED" && latest && <small>Semana do último check-in</small>}
        </div>
        <div className={styles.weekDays} role="group" aria-label={`Registros da semana de ${week[0]} a ${week[6]}`}>
          {week.map((date, index) => {
            const outcome = byDay.get(date)?.outcome;
            return <div className={styles.day} key={date}>
              <span>{daysOfWeek[index]}</span><span className={styles.dayMark} data-outcome={outcome ?? "EMPTY"}
                aria-label={`${daysOfWeek[index]}, ${date}: ${outcome ? outcomeLabels[outcome] : "Sem registro"}`} title={`${date} · ${outcome ? outcomeLabels[outcome] : "Sem registro"}`}>
                {outcome === "DONE" ? <Check size={14} /> : outcome === "PARTIAL" ? <Minus size={13} /> : outcome === "NOT_DONE" ? <X size={13} /> : outcome === "NO_OPPORTUNITY" ? <Clock3 size={12} /> : <span aria-hidden="true">·</span>}
              </span>
            </div>;
          })}
        </div>
      </div>
      <div className={styles.weekSummary}>
        <strong>{goal.trackingType === "ACTION" && goal.status === "COMPLETED" ? "Ação concluída" : target ? `${done} de ${target} ${target === 1 ? "dia" : "dias"} nesta semana` : `${done} ${done === 1 ? "dia com realização" : "dias com realização"} nesta semana`}</strong>
        {target !== null && target > 0 && <div className={styles.progress} role="img" aria-label={`${done} de ${target} dias registrados como realizados nesta semana`}><span style={{ width:`${Math.min(100,done/target*100)}%` }}/></div>}
        <p>{countDone ? `${countDone} ${countDone === 1 ? "check-in com realização registrada" : "check-ins com realização registrada"}.` : "Ainda não há realização registrada."} Ausência de registro não significa insucesso.</p>
      </div>
    </div> : <div className={styles.nonWeekly}>
      <CalendarDays size={16} aria-hidden="true" />
      {goal.observations.length ? <span>{goal.observations.length} {goal.observations.length === 1 ? "registro compartilhado" : "registros compartilhados"} · Último: {observationText(observations[0], goal)}</span> : <span>Ainda não há registros compartilhados para esta meta.</span>}
    </div>}

    <div className={styles.cardFooter}>
      {observations.length ? <GoalHistory key={goal.id} goal={goal} observations={observations} page={page} pages={totalPages} onPage={setHistoryPage}/> : <p className={styles.noHistory}>Histórico: nenhum registro disponível</p>}
      {target !== null && target > 0 && goal.status !== "PROPOSED" && <div className={styles.evolution}>
        <button type="button" className={styles.evolutionToggle} aria-expanded={evolutionOpen} onClick={()=>setEvolutionOpen(value=>!value)}><span>Evolução das últimas 4 semanas</span><ChevronDown size={15} className={evolutionOpen ? styles.up : ""}/></button>
        {evolutionOpen && <GoalEvolution goal={goal} />}
      </div>}
      {goal.status === "ACTIVE" && <div className={styles.completeAction}>
        {confirming ? <div className={styles.confirm} role="group" aria-label={`Confirmar conclusão da meta ${goal.title}`}>
          <span>Confirmar conclusão desta meta?</span>
          <button type="button" disabled={busy} className={styles.confirmButton} onClick={onComplete}>Confirmar</button>
          <button type="button" disabled={busy} className={styles.cancelButton} onClick={onCancelComplete}>Cancelar</button>
        </div> : <button type="button" disabled={busy} className={styles.endButton} onClick={onAskComplete}>Concluir meta</button>}
      </div>}
    </div>
  </article>;
}
function GoalHistory({goal, observations, page, pages, onPage}: {
  goal: CareGoal; observations: CareGoalObservation[]; page: number; pages: number; onPage(next: number): void;
}) {
  return <details className={styles.history}>
    <summary><span className={styles.historyIcon} aria-hidden="true"><ChevronDown size={17} /></span>
      <span>Histórico de registros ({observations.length})</span><small>Ver registros e comentários compartilhados</small></summary>
    <div className={styles.historyBody}>
      <ul className={styles.records}>{observations.slice((page-1)*8,page*8).map(observation => <li key={observation.id}>
        <span className={styles.recordDate}>{new Date(observation.createdAt).toLocaleString("pt-BR", {dateStyle:"short",timeStyle:"short"})}</span>
        <span className={styles.recordOutcome}>{observationText(observation,goal)}</span>
        {"note" in observation && observation.note && <p className={styles.recordNote}>{observation.note}</p>}
      </li>)}</ul>
      {pages>1 && <nav className={styles.pagination} aria-label={`Histórico da meta ${goal.title}`}>
        <button type="button" disabled={page === 1} onClick={()=>onPage(page-1)} aria-label="Página anterior"><ChevronLeft size={16}/></button>
        <span>Página {page} de {pages}</span>
        <button type="button" disabled={page === pages} onClick={()=>onPage(page+1)} aria-label="Próxima página"><ChevronRight size={16}/></button>
      </nav>}
    </div>
  </details>;
}
