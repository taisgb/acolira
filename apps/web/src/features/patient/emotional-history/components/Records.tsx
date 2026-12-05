"use client";

import { Fragment, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  CalendarRange,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Trash2,
} from "lucide-react";
import { v7 as uuid } from "uuid";
import type { Emotion, RecordItem, ToolAssignment, ToolSession } from "@/lib/types";
import { api } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import { EmotionGlyph } from "@/features/emotions/components/EmotionGlyph";
import { faceInk } from "@/features/emotions/components/EmotionFace";
import { contextLabels } from "@/features/emotions/components/ContextCategories";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Pager } from "@/shared/ui/Pager";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { intensityLabels } from "@/features/patient/emotional-records/model/intensityLabels";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
import { RecordNote } from "@/features/patient/emotional-history/components/RecordNote";
import { RecordEditForm } from "@/features/patient/emotional-history/components/RecordEditForm";

function relativeDateTime(value: string) {
  const date = new Date(value);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return `Hoje, ${time}`;
  if (days === 1) return `Ontem, ${time}`;
  return `${date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}, ${time}`;
}

function dayKey(value: string) {
  const d = new Date(value);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(value: string) {
  const date = new Date(value);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return "Hoje";
  if (days === 1) return "Ontem";
  const text = date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function timeOnly(value: string) {
  return new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Intensidade em pontos (cor da emoção) e áreas como etiquetas neutras. */
function RecordInfo({ intensity, tags, code }: { intensity: number; tags?: string[] | null; code: string }) {
  return (
    <div className="patient-history-row-info">
      <span className="intensity-dots" role="img" aria-label={`Intensidade ${intensity} de 5`} style={{ "--dot": faceInk(code) } as CSSProperties}>
        {[1, 2, 3, 4, 5].map((step) => <i key={step} className={step <= intensity ? "is-on" : undefined} />)}
        <span aria-hidden="true">{intensity}/5</span>
      </span>
      {!!tags?.length && (
        <ul className="patient-history-row-tags" aria-label="Áreas relacionadas">
          {tags.map((tag) => <li key={tag}>{contextLabels[tag] || tag}</li>)}
        </ul>
      )}
    </div>
  );
}

export function Records({
  patientId,
  compact = false,
  history = false,
}: {
  patientId?: string;
  compact?: boolean;
  history?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  return (
    <RecordPage
      key={history ? "patient-history" : offset}
      patientId={patientId}
      compact={compact}
      history={history}
      offset={offset}
      setOffset={setOffset}
    />
  );
}
function RecordPage({
  patientId,
  compact,
  history,
  offset,
  setOffset,
}: {
  patientId?: string;
  compact: boolean;
  history: boolean;
  offset: number;
  setOffset: (v: number) => void;
}) {
  const [period, setPeriod] = useState("30");
  const [emotionFilter, setEmotionFilter] = useState("");
  const [contextFilter, setContextFilter] = useState("");
  const [intensityFilter, setIntensityFilter] = useState("");
  const from = useMemo(() => {
    if (!history || period === "all") return null;
    const days = Number(period);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - days + 1);
    return start.toISOString();
  }, [history, period]);
  const query = new URLSearchParams({limit: String(compact ? 3 : 20),offset: String(offset)});
  if (history && from) query.set("from", from);
  if (history && emotionFilter) query.set("emotionId", emotionFilter);
  if (history && contextFilter) query.set("contextTag", contextFilter);
  if (history && intensityFilter) query.set("intensity", intensityFilter);
  const result = useResource<RecordItem[]>(
    (patientId ? `/psychologist/patients/${patientId}` : "") +
      `/emotional-records?${query.toString()}`,
  );
  const emotions = useResource<Emotion[]>("/emotions/history");
  const assignments = useResource<ToolAssignment[]>(!patientId ? "/me/tool-assignments?limit=100&offset=0" : null);
  const thoughtAssignment = assignments.data?.find(a => a.toolCode === "TCC-001" && a.status === "ACTIVE" && Date.parse(a.availableFrom) <= Date.now());
  const router = useRouter();
  const [starting, setStarting] = useState("");
  async function startThought(recordId: string) {
    if (!thoughtAssignment || starting) return;
    setStarting(recordId); setError("");
    try { const session = await api<ToolSession>("/tool-sessions", "POST", { toolVersionId: thoughtAssignment.toolVersionId, assignmentId: thoughtAssignment.id, sourceEmotionalRecordId: recordId }, { "idempotency-key": uuid() }); router.push(`/app/ferramentas/sessoes/${session.id}`); }
    catch (e) { setError(ErrorText(e)); } finally { setStarting(""); }
  }
  const [error, setError] = useState(""), [editing, setEditing] = useState<RecordItem | null>(null), [saving, setSaving] = useState(false);
  const confirmation = useConfirmDialog();
  async function update(record: RecordItem, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!fd.get("emotionVariantId") && (fd.get("emotionId") !== record.emotionId || record.emotionVariantId !== null)) { setError("Escolha a palavra que descreve melhor a emoção."); return; }
    if (fd.getAll("contextTags").length < 1) { setError("Selecione pelo menos uma categoria."); return; }
    setSaving(true); setError("");
    try {
      await api(`/emotional-records/${record.id}`, "PATCH", {
        operationId: uuid(),
        expectedVersion: record.version,
        emotionId: String(fd.get("emotionId")),
        emotionVariantId: String(fd.get("emotionVariantId") || "") || null,
        intensity: Number(fd.get("intensity")),
        context: String(fd.get("context") || "") || null,
        contextTags: fd.getAll("contextTags").map(String),
        contextAnalysisAllowed: true,
      });
      setEditing(null); result.reload();
    } catch (e) { setError(ErrorText(e)); }
    finally { setSaving(false); }
  }
  async function remove(record: RecordItem) {
    if (!(await confirmation.confirm({
      title: "Excluir registro?",
      description: "Este registro será removido do seu histórico. Esta ação não pode ser desfeita.",
      confirmLabel: "Excluir registro",
      destructive: true,
    }))) return;
    try {
      await api(
        `/emotional-records/${record.id}?expectedVersion=${record.version}`,
        "DELETE",
      );
      result.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  const hasHistoryFilters = period !== "30" || !!emotionFilter || !!contextFilter || !!intensityFilter;
  function updateHistoryFilter(change: () => void) {
    change();
    setOffset(0);
  }
  function resetHistoryFilters() {
    updateHistoryFilter(() => {
      setPeriod("30");
      setEmotionFilter("");
      setContextFilter("");
      setIntensityFilter("");
    });
  }
  return (
    <>
    {history && <div className="patient-history-filters" role="group" aria-label="Filtrar registros do histórico">
      <label className="patient-history-filter">
        <CalendarRange size={18} aria-hidden="true" />
        <span><strong>Período</strong><select value={period} onChange={event => updateHistoryFilter(() => setPeriod(event.target.value))}>
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="all">Todo o período</option>
        </select></span>
      </label>
      <label className="patient-history-filter">
        <Activity size={18} aria-hidden="true" />
        <span><strong>Emoção</strong><select value={emotionFilter} onChange={event => updateHistoryFilter(() => setEmotionFilter(event.target.value))}>
          <option value="">Todas</option>{emotions.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></span>
      </label>
      <label className="patient-history-filter">
        <Tag size={18} aria-hidden="true" />
        <span><strong>Áreas relacionadas</strong><select value={contextFilter} onChange={event => updateHistoryFilter(() => setContextFilter(event.target.value))}>
          <option value="">Todos</option>{Object.entries(contextLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></span>
      </label>
      <label className="patient-history-filter">
        <SlidersHorizontal size={18} aria-hidden="true" />
        <span><strong>Intensidade</strong><select value={intensityFilter} onChange={event => updateHistoryFilter(() => setIntensityFilter(event.target.value))}>
          <option value="">Todas</option>{[1,2,3,4,5].map(value => <option key={value} value={value}>{intensityLabels[value]} ({value}/5)</option>)}
        </select></span>
      </label>
      <button type="button" className="patient-history-clear" onClick={resetHistoryFilters} disabled={!hasHistoryFilters}>
        <RotateCcw size={15} aria-hidden="true" /> Limpar filtros
      </button>
    </div>}
    {history && offset === 0 && !!result.data?.length && (() => {
      const items = result.data;
      const counts = new Map<string, number>();
      for (const item of items) counts.set(item.emotionId, (counts.get(item.emotionId) ?? 0) + 1);
      const topId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const topName = emotions.data?.find(item => item.id === topId)?.name;
      const complete = items.length < 20;
      return (
        <dl className="patient-history-summary" aria-label="Resumo do período">
          <div><dd>{complete ? items.length : "20+"}</dd><dt>{complete ? "Registros no período" : "Registros no período (mostrando os mais recentes)"}</dt></div>
          <div><dd>{topName ?? "—"}</dd><dt>{complete ? "Emoção mais presente" : "Emoção mais presente nos recentes"}</dt></div>
        </dl>
      );
    })()}
    <Resource {...result} loadingVariant="list">
      {error && <Message error>{error}</Message>}
      {!result.data?.length ? (
        <Empty
          title={history ? (hasHistoryFilters ? "Nenhum registro com esses filtros" : "Nenhum registro neste período") : patientId ? "Ainda não há registros disponíveis" : compact ? "Nenhum registro recente" : "Ainda não há registros por aqui"}
          compact={compact}
          action={history && hasHistoryFilters ? (
            <Button variant="outline" onClick={resetHistoryFilters}>Limpar filtros</Button>
          ) : !patientId && !compact ? (
            <Button asChild>
              <Link href="/app/registro">Registrar emoção</Link>
            </Button>
          ) : undefined}
        >
          {history ? (hasHistoryFilters ? "Tente outro período, emoção ou intensidade, ou limpe os filtros para ver todos os registros." : "Registre uma emoção ou escolha \"Todo o período\" para rever registros mais antigos.")
            : patientId
            ? "Os registros compartilhados por este vínculo aparecerão aqui."
            : compact
              ? "Quando você registrar uma emoção, ela aparecerá neste resumo."
              : "Registre como você está se sentindo para começar a construir seu histórico."}
        </Empty>
      ) : (
        result.data.map((r, index, list) => {
          const newDay = history && (index === 0 || dayKey(list[index - 1].occurredAt) !== dayKey(r.occurredAt));
          const recordEmotion = emotions.data?.find((item) => item.id === r.emotionId);
          const recordVariant = recordEmotion?.variants.find((item) => item.id === r.emotionVariantId);
          return (
            <Fragment key={r.id}>
            {newDay && <h2 className="patient-history-day">{dayLabel(r.occurredAt)}</h2>}
            <article className={`entry emotional-record ${patientId ? "professional-record" : "patient-record"} ${compact ? "is-compact" : ""} ${history ? "patient-history-record" : ""}`}>
              {compact && !patientId ? (
                <div className="patient-recent-row">
                  <span className="record-emotion-icon" style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                    <EmotionGlyph code={recordEmotion?.code || ""} />
                  </span>
                  <div className="patient-recent-row-copy">
                    <h3>{recordEmotion?.name || "Registro emocional"}{recordVariant ? ` · ${recordVariant.name}` : ""}</h3>
                    <RecordInfo intensity={r.intensity} tags={r.contextTags} code={recordEmotion?.code || ""} />
                  </div>
                  <time dateTime={r.occurredAt}>{relativeDateTime(r.occurredAt)}</time>
                </div>
              ) : history ? (
                <div className="patient-history-row">
                  <span className="record-emotion-icon" aria-hidden="true">
                    <EmotionGlyph code={recordEmotion?.code || ""} />
                  </span>
                  <div className="patient-history-row-copy">
                    <div className="patient-history-row-head">
                      <h3>{recordEmotion?.name || "Registro emocional"}{recordVariant ? ` · ${recordVariant.name}` : ""}</h3>
                      <div className="patient-history-row-meta">
                        <time dateTime={r.occurredAt}>{timeOnly(r.occurredAt)}</time>
                        <details className="entry-menu record-entry-menu">
                          <summary aria-label={`Ações do registro de ${recordEmotion?.name || "emoção"}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                          <div className="entry-menu-popover">
                            {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                            <Button variant="ghost" size="sm" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); setEditing(r); }}><Pencil />Editar</Button>
                            <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                          </div>
                        </details>
                      </div>
                    </div>
                    <RecordInfo intensity={r.intensity} tags={r.contextTags} code={recordEmotion?.code || ""} />
                    {r.context && <RecordNote text={r.context} />}
                  </div>
                </div>
              ) : (
                <>
                  <div className="emotional-record-main">
                    <span className="record-emotion-icon" style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                      <EmotionGlyph code={recordEmotion?.code || ""} />
                    </span>
                    <div className="emotional-record-copy">
                      <h3>{recordEmotion?.name || "Registro emocional"}</h3>
                      {recordVariant && <span className="record-variant">{recordVariant.name}</span>}
                      <small>{dateTime(r.occurredAt)}</small>
                    </div>
                    <span className="intensity-badge" aria-label={`Intensidade ${r.intensity} de 5: ${intensityLabels[r.intensity] || ""}`}>
                      <span>{intensityLabels[r.intensity] || "Intensidade"}</span>
                      <small>{r.intensity}/5</small>
                    </span>
                  {!patientId && !compact && (
                    <details className="entry-menu record-entry-menu">
                      <summary aria-label="Ações do registro"><MoreHorizontal size={18} aria-hidden="true" /></summary>
                      <div className="entry-menu-popover">
                        {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                        <Button variant="ghost" size="sm" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); setEditing(r); }}><Pencil />Editar</Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                      </div>
                    </details>
                  )}
                  </div>
                  {!compact && r.context && (
                    <div className="record-context">
                      <span>Contexto</span>
                      <p>{r.context}</p>
                    </div>
                  )}

                </>
              )}
            </article>
            </Fragment>
          );
        })
      )}
      {!compact && !(result.data?.length === 0 && offset === 0) && (
        <Pager
          offset={offset}
          count={result.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
    {confirmation.dialog}
    {editing && (
      <Dialog open focusTitle title="Editar registro" description="Ajuste a emoção, a intensidade ou as áreas relacionadas." onClose={() => setEditing(null)}>
        <RecordEditForm record={editing} emotions={emotions.data || []} saving={saving} onCancel={() => setEditing(null)} onSubmit={(e) => update(editing, e)} />
      </Dialog>
    )}
    </>
  );
}
