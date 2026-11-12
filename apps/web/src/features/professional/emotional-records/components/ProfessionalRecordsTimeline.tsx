"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Info, MoreHorizontal, SlidersHorizontal } from "lucide-react";
import type { Emotion, RecordItem } from "@/lib/types";
import { Empty } from "@/shared/ui/Empty";
import { Loading } from "@/shared/ui/Loading";
import { Message } from "@/shared/ui/Message";
import { useResource } from "@/shared/hooks/useResource";
import { EmotionGlyph, emotionTone } from "@/features/emotions/components/EmotionGlyph";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import { contextLabels } from "@/features/emotions/components/ContextCategories";

const PAGE_SIZE = 20;
const periodOptions = [
  { value: "all", label: "Todos os períodos" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
] as const;
type Period = (typeof periodOptions)[number]["value"];

function dateKey(value: string): string {
  const date = new Date(value);
  const pieces = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const pick = (kind: string) => pieces.find(part => part.type === kind)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}
function dayLabel(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}
function timeLabel(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function intensityLabel(intensity: number): string {
  if (intensity <= 2) return "Baixa";
  if (intensity === 3) return "Moderada";
  return "Forte";
}
function fromDate(period: Period): string | null {
  if (period === "all") return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (Number(period) - 1));
  return start.toISOString();
}

export function ProfessionalRecordsTimeline({patientId}: {patientId: string}) {
  const [period, setPeriod] = useState<Period>("all");
  const [emotionId, setEmotionId] = useState("all");
  const [page, setPage] = useState(0);
  const emotions = useResource<Emotion[]>("/emotions/history");
  const recordUrl = useMemo(() => {
    const params = new URLSearchParams({limit: String(PAGE_SIZE + 1), offset: String(page * PAGE_SIZE)});
    const from = fromDate(period);
    if (from) params.set("from", from);
    if (emotionId !== "all") params.set("emotionId", emotionId);
    return `/psychologist/patients/${patientId}/emotional-records?${params.toString()}`;
  }, [emotionId, page, patientId, period]);
  const resource = useResource<RecordItem[]>(recordUrl);
  const hasNext = (resource.data?.length ?? 0) > PAGE_SIZE;
  const emotionsById = useMemo(() => new Map(emotions.data?.map(emotion => [emotion.id, emotion]) ?? []), [emotions.data]);
  const groups = useMemo(() => {
    const records = resource.data?.slice(0, PAGE_SIZE) ?? [];
    const result: { day: string; label: string; items: RecordItem[] }[] = [];
    for (const record of records) {
      const day = dateKey(record.occurredAt);
      const last = result[result.length - 1];
      if (last?.day === day) last.items.push(record);
      else result.push({day, label: dayLabel(record.occurredAt), items: [record]});
    }
    return result;
  }, [resource.data]);

  return <section className="professional-records-timeline" aria-label="Histórico emocional compartilhado">
    <div className="professional-timeline-heading">
      <div>
        <h2>Registros compartilhados</h2>
        <p>Acompanhe as emoções registradas pelo paciente, em ordem cronológica.</p>
      </div>
      <div className="professional-timeline-filters" aria-label="Filtros de registros">
        <label className="professional-timeline-filter">
          <CalendarDays size={17} aria-hidden="true" />
          <span className="sr-only">Filtrar por período</span>
          <select aria-label="Filtrar por período" value={period} onChange={event => {setPeriod(event.target.value as Period); setPage(0);}}>
            {periodOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="professional-timeline-filter">
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span className="sr-only">Filtrar por emoção</span>
          <select aria-label="Filtrar por emoção" value={emotionId} onChange={event => {setEmotionId(event.target.value); setPage(0);}} disabled={emotions.loading || !emotions.data}>
            <option value="all">Todas as emoções</option>
            {emotions.data?.map(emotion => <option key={emotion.id} value={emotion.id}>{emotion.name}</option>)}
          </select>
        </label>
      </div>
    </div>
    {emotions.error && <Message error>Não foi possível carregar o catálogo de emoções. Os registros ainda podem ser consultados.</Message>}
    {resource.error ? <Message error>Não foi possível carregar os registros. <button type="button" className="patient-profile-inline-link" onClick={resource.reload}>Tentar novamente</button></Message> :
      resource.loading ? <Loading variant="list" /> :
      groups.length === 0 ? <Empty title={period !== "all" || emotionId !== "all" ? "Nenhum registro encontrado" : "Ainda não há registros compartilhados"}>
        {period !== "all" || emotionId !== "all" ? "Não existem registros acessíveis com os filtros selecionados." : "Quando o paciente compartilhar registros emocionais, eles aparecerão aqui."}
      </Empty> : <div className="professional-timeline">
        {groups.map(group => <section key={group.day} className="professional-timeline-day" aria-label={`Registros de ${group.label}`}>
          <h3 className="professional-timeline-date">{group.label}</h3>
          <div className="professional-timeline-day-items">
            {group.items.map(record => {
              const emotion = emotionsById.get(record.emotionId);
              const variant = emotion?.variants.find(item => item.id === record.emotionVariantId);
              const tone = emotionTone(emotion?.code ?? "");
              const categories = (record.contextTags ?? [])
                .filter(code => Object.prototype.hasOwnProperty.call(contextLabels, code))
                .map(code => ({ code, label: contextLabels[code] }));
              return <article className="professional-timeline-record" key={record.id}>
                <span className={`professional-timeline-icon professional-timeline-icon--${tone}`} style={{ backgroundColor: emotionColors(emotion?.code).background, color: emotionColors(emotion?.code).foreground }} aria-hidden="true"><EmotionGlyph code={emotion?.code ?? ""} size={24}/></span>
                <div className="professional-timeline-record-body">
                  <div className="professional-timeline-record-top">
                    <div className="professional-timeline-record-info">
                      <h4>{emotion?.name ?? (emotions.loading ? "Carregando emoção…" : "Registro emocional")}</h4>
                      {variant && <span className="professional-timeline-variant">{variant.name}</span>}
                      <time dateTime={record.occurredAt}><Clock3 size={13} aria-hidden="true" /> {dayLabel(record.occurredAt)}, {timeLabel(record.occurredAt)}</time>
                    </div>
                    <span className={`professional-timeline-intensity professional-timeline-intensity--${record.intensity}`} aria-label={`Intensidade ${record.intensity} de 5, ${intensityLabel(record.intensity)}`}>
                      <span className="professional-timeline-intensity-bars" aria-hidden="true">{[1,2,3,4,5].map(level => <i key={level} className={level <= record.intensity ? "is-filled" : ""}/>)}</span>
                      <strong>{intensityLabel(record.intensity)}</strong><span>{record.intensity}/5</span>
                    </span>
                    <details className="professional-timeline-more">
                      <summary aria-label="Detalhes do registro"><MoreHorizontal size={19} aria-hidden="true" /></summary>
                      <div className="professional-timeline-more-content"><Info size={14} aria-hidden="true"/> Somente leitura. O paciente mantém o controle sobre seus registros.</div>
                    </details>
                  </div>
                  {(record.context || categories.length > 0) && <div className="professional-timeline-context">
                    {record.context && <div className="professional-timeline-context-description">
                      <strong>Contexto</strong>
                      <p>{record.context}</p>
                    </div>}
                    {categories.length > 0 && <div className="professional-timeline-context-categories">
                      <strong>Áreas relacionadas</strong>
                      <ul className="professional-timeline-context-tags" aria-label="Áreas relacionadas a este registro">
                        {categories.map(category => <li key={category.code} className="professional-timeline-context-tag">{category.label}</li>)}
                      </ul>
                    </div>}
                  </div>}
                </div>
              </article>;
            })}
          </div>
        </section>)}
      </div>}
    {!resource.loading && !resource.error && (page > 0 || hasNext) && <div className="professional-timeline-pager">
      <span>Página {page + 1}</span>
      <div>
        <button type="button" disabled={page === 0} onClick={() => setPage(value => Math.max(0, value - 1))}><ChevronLeft size={16} aria-hidden="true" /> Anterior</button>
        <button type="button" disabled={!hasNext} onClick={() => setPage(value => value + 1)}>Próxima <ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </div>}
    <p className="professional-timeline-privacy">Os registros apresentados respeitam o vínculo ativo e o histórico autorizado pelo paciente.</p>
  </section>;
}
