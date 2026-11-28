"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientDetail.module.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ArrowRight, CalendarDays, ChartNoAxesColumnIncreasing,
  Clock3, FileText, Info, Link2, Mic, NotebookPen, Unlink, RefreshCw, Search, ArrowDownUp,
} from "lucide-react";
import { api, authenticatedAudioBlobUrl } from "@/lib/api";
import type { PatientOverview, Patient, Relationship, SessionItem } from "@/lib/types";
import { ErrorText } from "@/shared/lib/error-text";
import { Loading } from "@/shared/ui/Loading";
import { Message } from "@/shared/ui/Message";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { PatientPhotoBadge } from "@/features/professional/patients/components/PatientPhotoBadge";
import { EmotionGlyph, emotionTone } from "@/features/emotions/components/EmotionGlyph";
import { ProfessionalRecordsTimeline } from "@/features/professional/emotional-records/components/ProfessionalRecordsTimeline";
import { PatientAnalytics } from "@/features/professional/analytics/screens/PatientAnalytics";
import { ProfessionalPatientTools } from "@/features/professional/tools/screens/ProfessionalPatientTools";
import { CareGoals } from "@/features/goals/screens/CareGoals";
import { addDays, daysEndingAt, isCalendarDate, todayLocal, weekdayShortLabel } from "@/lib/calendar-date";

// tabulação de telas do paciente, com visão geral, registros, relatórios, atividades, metas, próxima sessão e vínculo.
const tabs = [
  { id: "overview", label: "Visão geral" },
  { id: "registros", label: "Registros" },
  { id: "analytics", label: "Relatórios" },
  { id: "ferramentas", label: "Atividades" },
  { id: "metas", label: "Metas" },
  { id: "proxima-sessao", label: "Para a próxima sessão" },
  { id: "vinculo", label: "Vínculo" },
] as const;
type Tab = (typeof tabs)[number]["id"];

function dateLabel(value: string) {
  const valueDate = new Date(value);
  return Number.isNaN(valueDate.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(valueDate);
}
function dateTimeLabel(value: string) {
  const valueDate = new Date(value);
  return Number.isNaN(valueDate.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", {dateStyle:"short",timeStyle:"short"}).format(valueDate);
}
function durationLabel(start: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(start).getTime()) / 86400000));
  if (!Number.isFinite(days)) return "—";
  if (days < 30) return `${days} ${days === 1 ? "dia" : "dias"}`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? "ano" : "anos"}`;
}
function historyLabel(value: string | null | undefined) {
  if (!value) return "Não informado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Não informado";
  return date.getUTCFullYear() <= 1 ? "Todo o histórico" : `A partir de ${dateLabel(value)}`;
}
const formatInteger = (value: number) => value.toLocaleString("pt-BR");

type OverviewProps = {
  relationship: Relationship;
  analytics: ReturnType<typeof useResource<PatientOverview>>;
  onTab: (tab: Tab) => void;
};

//Função que retorna a seção de visão geral do paciente, incluindo métricas, emoções mais frequentes, frequência de registros e
//  informações do vínculo e próxima sessão.
function Metric({title, value, detail, icon: Icon, tone}: {
  title: string; value: string; detail: string;
  icon: typeof FileText; tone: string;
}) {
  return <article className={withStyles(viewStyles, "patient-profile-metric")}>
    <span className={withStyles(viewStyles, `patient-profile-metric-icon tone-${tone}`)} aria-hidden="true"><Icon size={21}/></span>
    <div><p>{title}</p><strong>{value}</strong><small>{detail}</small></div>
  </article>;
}

//Função que retorna a seção de visão geral do paciente, incluindo métricas, emoções mais frequentes, frequência de registros e informações do
// vínculo e próxima sessão.
function Overview({relationship, analytics, onTab}: OverviewProps) {
  // Resposta sem `summary` (formato inesperado) é tratada como indicadores indisponíveis, sem derrubar a página.
  const stats = analytics.data?.summary ? analytics.data : undefined;
  const malformed = Boolean(analytics.data) && !stats;
  const daily = useMemo(() => {
    // Dias de calendário do paciente, como vêm do servidor; sem reinterpretar em UTC nem no fuso do aparelho.
    const rows = stats?.daily ?? [];
    const latest = rows.reduce<string | null>((max, row) => isCalendarDate(row.date) && (!max || row.date > max) ? row.date : max, null);
    const byDay = new Map(
      (stats?.daily ?? []).map(day => [day.date, day])
    ); // Mapeia datas para linhas de dados
    // Último dia da janela no calendário do paciente (window.to é exclusivo); sem window (API anterior), o último dia da série.
    const windowEnd = stats?.window?.to && isCalendarDate(stats.window.to.slice(0, 10)) ? addDays(stats.window.to.slice(0, 10), -1) : null;
    return daysEndingAt(windowEnd ?? latest ?? todayLocal(), 7).map(dateKey => {
      const row = byDay.get(dateKey);
      return {date: dateKey, label: weekdayShortLabel(dateKey), count: row?.recordCount ?? 0, available: row?.coverage === "AVAILABLE" || row?.coverage === "IN_PROGRESS"};
    });
  }, [stats]);
  const last = stats?.summary?.lastRecordedAt ?? null;
  const frequency = [...(stats?.summary?.frequencies ?? [])].sort((a,b) => b.count - a.count).slice(0, 3);
  const maximum = Math.max(1, ...daily.map(day => day.count));
  return <div className={withStyles(viewStyles, "patient-profile-overview")}>
    {(analytics.error || malformed) && <Message error>Não foi possível carregar os indicadores. <button type="button" className={withStyles(viewStyles, "patient-profile-inline-link")} onClick={analytics.reload}>Tentar novamente</button></Message>}
    {!stats && analytics.loading ? <Loading variant="stats"/> : <>
      <div className={withStyles(viewStyles, "patient-profile-metrics")} aria-label="Indicadores descritivos do paciente">
        <Metric icon={FileText} tone="blue" title="Registros · 30 dias" value={stats ? formatInteger(stats.summary.recordCount) : "—"} detail="Compartilhados e acessíveis"/>
        <Metric icon={ChartNoAxesColumnIncreasing} tone="green" title="Média semanal" value={stats ? (stats.summary.recordCount * 7 / 30).toLocaleString("pt-BR", {maximumFractionDigits:1}) : "—"} detail="Últimos 30 dias"/>
        <Metric icon={Clock3} tone="purple" title="Último registro no período" value={last ? dateLabel(last) : "—"} detail={last ? dateTimeLabel(last) : "Nenhum nos últimos 30 dias"}/>
        <Metric icon={CalendarDays} tone="sand" title="Tempo de vínculo" value={durationLabel(relationship.startedAt)} detail={`Desde ${dateLabel(relationship.startedAt)}`}/>
      </div>
      {stats && stats.window && !stats.window.historyComplete && <div className={withStyles(viewStyles, "patient-profile-data-note")}><Info size={16} aria-hidden="true" />O histórico compartilhado é parcial. Os indicadores consideram somente dados autorizados.</div>}
      <div className={withStyles(viewStyles, "patient-profile-insights")}>
        <section className={withStyles(viewStyles, "patient-profile-card")} aria-labelledby="patient-emotions-title">
          <div className={withStyles(viewStyles, "patient-profile-card-head")}><h2 id="patient-emotions-title">Emoções mais frequentes</h2><span>Últimos 30 dias</span></div>
          {frequency.length ? <div className={withStyles(viewStyles, "patient-profile-emotions")}>{frequency.map(item => <div className={withStyles(viewStyles, "patient-profile-emotion")} key={item.emotionId}>
            <span className={withStyles(viewStyles, `patient-profile-emotion-symbol professional-home-record-icon--${emotionTone(item.code ?? "")}`)} aria-hidden="true"><EmotionGlyph code={item.code ?? ""} size={19}/></span>
            <div className={withStyles(viewStyles, "patient-profile-emotion-main")}><div><span>{item.name ?? "Emoção"}</span><strong>{item.percentage.toLocaleString("pt-BR", {maximumFractionDigits:1})}%</strong></div><div className={withStyles(viewStyles, "patient-profile-emotion-track")}><span style={{width:`${Math.min(100,Math.max(0,item.percentage))}%`}}/></div></div>
          </div>)}</div> : <p className={withStyles(viewStyles, "patient-profile-empty")}>Nenhuma emoção compartilhada neste período.</p>}
          <p className={withStyles(viewStyles, "patient-profile-disclaimer")}>Percentuais por registro, sem interpretação clínica automática.</p>
          <button type="button" className={withStyles(viewStyles, "patient-profile-inline-link")} onClick={() => onTab("analytics")}>Ver relatórios <ArrowRight size={15} aria-hidden="true" /></button>
        </section>
        <section className={withStyles(viewStyles, "patient-profile-card")} aria-labelledby="patient-week-title">
          <div className={withStyles(viewStyles, "patient-profile-card-head")}><h2 id="patient-week-title">Frequência de registros</h2><span>Últimos 7 dias</span></div>
          {stats ? <div className={withStyles(viewStyles, "patient-profile-week")} role="img" aria-label={daily.map(day=>`${day.label}: ${day.available ? `${day.count} registros` : "sem acesso completo"}`).join("; ")}>
            {daily.map(day => <div className={withStyles(viewStyles, "patient-profile-week-day")} key={day.date}><span className={withStyles(viewStyles, "patient-profile-week-bar-area")}><span className={withStyles(viewStyles, `patient-profile-week-bar ${day.available ? "" : "is-partial"}`)} style={{height:`${day.count ? Math.max(10, day.count / maximum * 100) : 3}%`}} /></span><strong>{day.available ? day.count : "—"}</strong><small>{day.label}</small></div>)}
          </div> : <p className={withStyles(viewStyles, "patient-profile-empty")}>Frequência não disponível.</p>}
          <p className={withStyles(viewStyles, "patient-profile-disclaimer")}>Ausência de registro não indica ausência de emoções.</p>
        </section>
      </div>
      <div className={withStyles(viewStyles, "patient-profile-info-grid")}>
        <RelationshipCard relationship={relationship} onTab={onTab}/>
        <NextSessionCard onTab={onTab}/>
      </div>
    </>}
  </div>;
}

// Função que retorna o rótulo de duração do vínculo com base na data de início. Se a data for inválida, retorna "—".
//  Se o vínculo tiver menos de 30 dias, retorna o número de dias. Se tiver menos de 12 meses, retorna o número de meses.
// Caso contrário, retorna o número de anos.
function RelationshipCard({relationship, onTab, compact = false}: {relationship: Relationship; onTab: (tab:Tab)=>void; compact?:boolean}) {
  return <section className={withStyles(viewStyles, "patient-profile-card")} aria-labelledby="patient-relationship-heading">
    <div className={withStyles(viewStyles, "patient-profile-card-head")}><h2 id="patient-relationship-heading">Informações do vínculo</h2>{!compact && <button type="button" className={withStyles(viewStyles, "patient-profile-soft-action")} onClick={()=>onTab("vinculo")}><Link2 size={15} aria-hidden="true"/> Gerenciar vínculo</button>}</div>
    <dl className={withStyles(viewStyles, "patient-profile-data-list")}>
      <div><dt>Situação</dt><dd>{relationship.status === "ACTIVE" ? "Ativo" : "Encerrado"}</dd></div>
      <div><dt>Início</dt><dd>{dateLabel(relationship.startedAt)}</dd></div>
      <div><dt>Histórico autorizado</dt><dd>{historyLabel(relationship.historyAccessFrom)}</dd></div>
      <div><dt>Compartilhamento</dt><dd>Conforme autorização do paciente</dd></div>
    </dl>
  </section>;
}

//Função que retorna a seção "Para a próxima sessão" com informações sobre os textos e áudios compartilhados pelo paciente para retomar no próximo
// atendimento.
function NextSessionCard({ onTab, compact = false }: {onTab:(tab:Tab)=>void;compact?:boolean}) {
  return <section className={withStyles(viewStyles, "patient-profile-card")} aria-labelledby="patient-next-session-heading">
    <div className={withStyles(viewStyles, "patient-profile-card-head")}><h2 id="patient-next-session-heading">Para a próxima sessão</h2>{!compact && <button type="button" className={withStyles(viewStyles, "patient-profile-soft-action")} onClick={()=>onTab("proxima-sessao")}><NotebookPen size={15} aria-hidden="true"/> Ver assuntos</button>}</div>
    <div className={withStyles(viewStyles, "patient-profile-session-summary")}>
      <p>Este espaço reúne os textos e áudios registrados pelo paciente para retomar no próximo atendimento.</p>
      <ul className={withStyles(viewStyles, "patient-profile-session-bullets")}>
        <li>Assuntos anotados em texto</li>
        <li>Áudios enviados pelo paciente quando o plano permitir</li>
        <li>Data e horário de cada compartilhamento</li>
      </ul>
    </div>
  </section>;
}

// Funções auxiliares para a seção "Para a próxima sessão"
type SessionFilter = "ALL" | "TEXT" | "AUDIO";
type SessionSort = "RECENT" | "OLDEST";
const SESSION_PAGE_SIZE = 20;

function sessionAudioDuration(seconds: number | null) {
  if (seconds === null) return null;
  const duration = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(duration / 60)).padStart(2, "0")}:${String(duration % 60).padStart(2, "0")}`;
}

// Função que retorna a seção "Para a próxima sessão" com informações sobre os textos e áudios compartilhados pelo paciente para retomar no próximo
// atendimento. Inclui filtros, busca, ordenação e paginação dos itens compartilhados.
function NextSessionSection({ patientId }: { patientId: string }) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<SessionFilter>("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SessionSort>("RECENT");
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const audioUrlsRef = useRef<Record<string,string>>({});
  // PR-02: bumping the generation discards audio that arrives after unmount,
  // patient change or pagination, so late blobs are revoked and never shown.
  const audioGeneration = useRef(0);
  useEffect(()=>()=>{audioGeneration.current++;Object.values(audioUrlsRef.current).forEach(URL.revokeObjectURL);audioUrlsRef.current={};},[patientId]);
  const [audioErrors, setAudioErrors] = useState<Record<string, string>>({});
  const [audioLoading, setAudioLoading] = useState<string | null>(null);
  const items = useResource<SessionItem[]>(`/psychologist/patients/${patientId}/session-items?limit=${SESSION_PAGE_SIZE}&offset=${offset}`);
  const list = items.data;
  const matches = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("pt-BR");
    const selected = (list ?? []).filter(item => {
      if (filter !== "ALL" && item.type !== filter) return false;
      if (!normalized) return true;
      return (item.content ?? "").toLocaleLowerCase("pt-BR").includes(normalized) ||
        (item.type === "AUDIO" ? "áudio" : "anotação").includes(normalized);
    });
    return selected.sort((a, b) => {
      const difference = new Date(b.authoredAt).getTime() - new Date(a.authoredAt).getTime();
      return sort === "RECENT" ? difference : -difference;
    });
  }, [list, filter, search, sort]);

  //Função que reproduz o áudio compartilhado pelo paciente, obtendo a URL do blob autenticada e atualizando o estado de carregamento e erros.
  async function playAudio(id: string) {
    if (audioLoading === id) return;
    setAudioLoading(id);
    setAudioErrors(current => ({ ...current, [id]: "" }));
    const generation = audioGeneration.current;
    try {
      const url = await authenticatedAudioBlobUrl(`/psychologist/patients/${patientId}/session-items/${id}/audio`);
      if(generation!==audioGeneration.current){URL.revokeObjectURL(url);return;}
      if(audioUrlsRef.current[id])URL.revokeObjectURL(audioUrlsRef.current[id]);
      audioUrlsRef.current[id]=url;
      setAudioUrls(current => ({ ...current, [id]: url }));
    } catch(error) {
      if(generation===audioGeneration.current)setAudioErrors(current => ({ ...current, [id]: ErrorText(error) }));
    } finally {
      if(generation===audioGeneration.current)setAudioLoading(null);
    }
  }

  //Função que atualiza o estado de offset, revoga as URLs de áudio existentes e limpa os estados de áudio e erros.
  function goToOffset(next: number) {
    setOffset(next);
    audioGeneration.current++;
    setAudioLoading(null);
    Object.values(audioUrlsRef.current).forEach(URL.revokeObjectURL);
    audioUrlsRef.current={};
    setAudioUrls({});
    setAudioErrors({});
  }

  return <section className={withStyles(viewStyles, "patient-session")} aria-labelledby="patient-next-session-title">
    <div className={withStyles(viewStyles, "patient-session-heading")}>
      <div>
        <h2 id="patient-next-session-title">Para a próxima sessão</h2>
        <p>Textos e áudios compartilhados pelo paciente para conversar no próximo atendimento.</p>
      </div>
      <button type="button" className={withStyles(viewStyles, "patient-session-refresh")} onClick={items.reload} disabled={items.loading}>
        <RefreshCw size={16} aria-hidden="true" /> Atualizar
      </button>
    </div>

    <div className={withStyles(viewStyles, "patient-session-toolbar")}>
      <div className={withStyles(viewStyles, "patient-session-types")} role="group" aria-label="Filtrar por tipo de conteúdo">
        {([{id: "ALL", label: "Todos"}, {id: "TEXT", label: "Anotações"}, {id: "AUDIO", label: "Áudios"}] as const).map(type =>
          <button key={type.id} type="button" aria-pressed={filter === type.id} className={withStyles(viewStyles, filter === type.id ? "is-active" : "")} onClick={() => setFilter(type.id)}>{type.label}</button>
        )}
      </div>
      <div className={withStyles(viewStyles, "patient-session-search-wrap")}>
        <label className={withStyles(viewStyles, "patient-session-search")}>
          <Search size={17} aria-hidden="true" />
          <span className={withStyles(viewStyles, "sr-only")}>Buscar nos assuntos desta página</span>
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar nesta página…" />
        </label>
        <label className={withStyles(viewStyles, "patient-session-sort")}>
          <ArrowDownUp size={16} aria-hidden="true" />
          <span className={withStyles(viewStyles, "sr-only")}>Ordenação nesta página</span>
          <select value={sort} onChange={event => setSort(event.target.value as SessionSort)}>
            <option value="RECENT">Mais recentes</option>
            <option value="OLDEST">Mais antigos</option>
          </select>
        </label>
      </div>
    </div>

    {items.loading ? <Loading variant="list" /> : items.error ? <Message error>
      Não foi possível carregar os assuntos. {items.error}
      <button type="button" className={withStyles(viewStyles, "patient-profile-inline-link")} onClick={items.reload}>Tentar novamente</button>
    </Message> : !list?.length ? <div className={withStyles(viewStyles, "patient-session-empty")}>
      <span aria-hidden="true"><NotebookPen size={21}/></span>
      <div><h3>Nenhum assunto disponível</h3><p>Quando o paciente adicionar uma anotação ou áudio, ele aparecerá aqui conforme as permissões do vínculo.</p></div>
    </div> : matches.length ? <div className={withStyles(viewStyles, "patient-session-items")}>
      {matches.map(item => <article key={item.id} className={withStyles(viewStyles, "patient-session-item")}>
        <span className={withStyles(viewStyles, `patient-session-item-icon ${item.type === "AUDIO" ? "is-audio" : ""}`)} aria-hidden="true">
          {item.type === "AUDIO" ? <Mic size={19}/> : <NotebookPen size={19}/>}
        </span>
        <div className={withStyles(viewStyles, "patient-session-item-main")}>
          <div className={withStyles(viewStyles, "patient-session-item-top")}>
            <h3>{item.type === "AUDIO" ? "Áudio" : "Anotação"}</h3>
            <time dateTime={item.authoredAt}>{dateTimeLabel(item.authoredAt)}</time>
          </div>
          {item.type === "TEXT" ? <p className={withStyles(viewStyles, "patient-session-item-body")}>{item.content}</p> : <div className={withStyles(viewStyles, "patient-session-audio")}>
            {item.durationSeconds !== null && <span>Duração: {sessionAudioDuration(item.durationSeconds)}</span>}
            {audioUrls[item.id] ? <div className={withStyles(viewStyles, "patient-session-audio-controls")}>
              <audio controls preload="none" src={audioUrls[item.id]} aria-label={`Áudio compartilhado em ${dateTimeLabel(item.authoredAt)}`} />
              <button type="button" className={withStyles(viewStyles, "patient-session-reload-audio")} onClick={() => void playAudio(item.id)} disabled={audioLoading === item.id}>Atualizar áudio</button>
            </div> : <button type="button" className={withStyles(viewStyles, "patient-session-play")} disabled={audioLoading === item.id} onClick={() => void playAudio(item.id)}>
              {audioLoading === item.id ? "Preparando áudio…" : "Ouvir áudio"}
            </button>}
            {audioErrors[item.id] && <p className={withStyles(viewStyles, "patient-profile-audio-error")} role="alert">{audioErrors[item.id]}</p>}
          </div>}
        </div>
      </article>)}
    </div> : <div className={withStyles(viewStyles, "patient-session-empty")}>
      <span aria-hidden="true"><Search size={21}/></span>
      <div><h3>Nenhum resultado nesta página</h3><p>Experimente outro termo ou altere o filtro. A busca e a ordenação consideram somente os 20 itens da página atual.</p>
        <button type="button" className={withStyles(viewStyles, "patient-session-clear")} onClick={() => {setSearch("");setFilter("ALL");}}>Limpar filtros</button></div>
    </div>}

    {!items.loading && !items.error && Boolean(list?.length) && <div className={withStyles(viewStyles, "patient-session-footer")}>
      <span>Página {Math.floor(offset / SESSION_PAGE_SIZE) + 1} · Busca e filtros nesta página</span>
      <div className={withStyles(viewStyles, "patient-session-pagination")}>
        <button type="button" disabled={offset === 0} onClick={() => goToOffset(Math.max(0, offset - SESSION_PAGE_SIZE))}>Anterior</button>
        <button type="button" disabled={(list?.length ?? 0) < SESSION_PAGE_SIZE} onClick={() => goToOffset(offset + SESSION_PAGE_SIZE)}>Próxima</button>
      </div>
    </div>}
    <p className={withStyles(viewStyles, "patient-session-privacy")}>A leitura depende do vínculo ativo e do histórico autorizado. Apenas o paciente pode editar ou excluir os próprios assuntos.</p>
  </section>;
}

export function PatientDetail({id}: {id:string}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [endError, setEndError] = useState("");
  const [ending, setEnding] = useState(false);
  const router = useRouter();
  const confirmation = useConfirmDialog();
  const patients = useResource<Patient[]>("/psychologist/patients?limit=100&offset=0");
  const photos=useResource<string[]>("/psychologist/patients/photo-ids");
  const patient = patients.data?.find(item=>item.id===id) ?? null;
  const relationship = useResource<Relationship>(patient ? `/relationships/${patient.relationshipId}` : null);
  const activeRelationship = relationship.data?.status === "ACTIVE";
  const analytics = useResource<PatientOverview>(activeRelationship && tab === "overview" ? `/psychologist/patients/${id}/analytics/overview?days=30` : null);
  const name = patient?.displayName ?? "Paciente";

  async function endRelationship() {
    if (!patient || !activeRelationship || ending) return;
    const approved = await confirmation.confirm({
      title: `Encerrar vínculo com ${name}?`,
      description: "Você perderá o acesso aos registros e às informações compartilhadas por este paciente. Os dados permanecem pertencendo ao paciente e não serão excluídos. Esta ação exige um novo vínculo para voltar a acompanhar a pessoa.",
      confirmLabel: "Confirmar encerramento", destructive: true,
    });
    if (!approved) return;
    try {
      setEndError(""); setEnding(true);
      await api(`/relationships/${patient.relationshipId}/end`, "POST");
      router.replace("/app/pacientes");
      router.refresh();
    } catch(error) {
      setEndError(ErrorText(error)); setEnding(false);
      relationship.reload();
    }
  }

  return <div className={withStyles(viewStyles, "patient-detail-page patient-profile-page")}>
    <header className={withStyles(viewStyles, "patient-profile-hero")}>
      <div className={withStyles(viewStyles, "patient-profile-botanical")} aria-hidden="true"/>
      <div className={withStyles(viewStyles, "patient-profile-hero-content")}>
        <Link href="/app/pacientes" className={withStyles(viewStyles, "patient-profile-back")}><ArrowLeft size={16} aria-hidden="true"/> Voltar aos pacientes</Link>
        <span className={withStyles(viewStyles, "eyebrow")}>PACIENTE</span>
        <div className={withStyles(viewStyles, "patient-profile-heading")}><PatientPhotoBadge id={id} name={name} className={withStyles(viewStyles, "avatar patient-profile-avatar")} available={activeRelationship && Boolean(photos.data?.includes(id))}/><div><div className={withStyles(viewStyles, "patient-profile-name")}><h1>{patients.loading ? "Carregando paciente…" : name}</h1>{activeRelationship && <span className={withStyles(viewStyles, "patient-profile-status")}>Vínculo ativo</span>}</div><p>{relationship.data ? `Início do vínculo: ${dateLabel(relationship.data.startedAt)} · ${durationLabel(relationship.data.startedAt)} de acompanhamento` : "Acompanhamento emocional e informações autorizadas"}</p></div></div>
      </div>
      {activeRelationship && <button type="button" className={withStyles(viewStyles, "patient-profile-hero-action")} onClick={()=>setTab("registros")}>Ver registros <ArrowRight size={17} aria-hidden="true"/></button>}
    </header>
    {patients.error && <Message error>{patients.error} <button type="button" className={withStyles(viewStyles, "patient-profile-inline-link")} onClick={patients.reload}>Tentar novamente</button></Message>}
    {patients.loading && <Loading variant="content"/>}
    {!patients.loading && !patients.error && !patient && <Message error>Este paciente não está disponível entre seus vínculos ativos. <Link href="/app/pacientes" className={withStyles(viewStyles, "text-link")}>Voltar aos pacientes</Link></Message>}
    {patient && relationship.loading && <Loading variant="content"/>}
    {patient && relationship.error && <Message error>{relationship.error} <button type="button" className={withStyles(viewStyles, "patient-profile-inline-link")} onClick={relationship.reload}>Tentar novamente</button></Message>}
    {patient && relationship.data && !activeRelationship && <Message>Este vínculo não está ativo. O acompanhamento compartilhado não está disponível.</Message>}
    {endError && <Message error>{endError}</Message>}
    {patient && activeRelationship && relationship.data && <>
      <div className={withStyles(viewStyles, "tabs patient-detail-tabs patient-profile-tabs")} role="tablist" aria-label="Seções do acompanhamento">
        {tabs.map((item, index) => <button key={item.id} id={`patient-tab-${item.id}`} type="button" className={withStyles(viewStyles, tab === item.id ? "tab-active" : "")} role="tab" aria-selected={tab===item.id} aria-controls={`patient-panel-${item.id}`} tabIndex={tab===item.id?0:-1} onClick={()=>setTab(item.id)} onKeyDown={event=>{
          if (!["ArrowRight","ArrowLeft","Home","End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length-1 : event.key === "ArrowRight" ? (index+1)%tabs.length : (index-1+tabs.length)%tabs.length;
          setTab(tabs[next].id);
          const nextElement = document.getElementById(`patient-tab-${tabs[next].id}`);
          nextElement?.focus();
        }}>{item.label}</button>)}
      </div>
      <section className={withStyles(viewStyles, "patient-detail-content patient-profile-panel")} role="tabpanel" id={`patient-panel-${tab}`} aria-labelledby={`patient-tab-${tab}`}>
        {tab === "overview" ? <Overview relationship={relationship.data} analytics={analytics} onTab={setTab}/> :
          tab === "registros" ? <ProfessionalRecordsTimeline patientId={id} /> :
          tab === "analytics" ? <PatientAnalytics id={id}/> :
          tab === "ferramentas" ? <ProfessionalPatientTools patientId={id}/> :
          tab === "metas" ? <CareGoals patientId={id}/> :
          tab === "vinculo" ? <div className={withStyles(viewStyles, "patient-profile-subpage")}><RelationshipCard relationship={relationship.data} onTab={setTab} compact/><section className={withStyles(viewStyles, "patient-profile-card patient-profile-sensitive")}><div className={withStyles(viewStyles, "patient-profile-card-head")}><h2>Encerramento do vínculo</h2><Unlink size={19} aria-hidden="true"/></div><p>O encerramento revoga seu acesso ao acompanhamento e não exclui os registros do paciente. As permissões de histórico são definidas pelo próprio paciente.</p><button type="button" disabled={ending} className={withStyles(viewStyles, "patient-profile-destructive")} onClick={()=>void endRelationship()}><Unlink size={16} aria-hidden="true"/>{ending ? "Encerrando vínculo…" : "Encerrar vínculo"}</button></section></div> :
          <NextSessionSection patientId={id} />}
      </section>
    </>}
    {confirmation.dialog}
  </div>;
}
