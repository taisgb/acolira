"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Records.module.css";
import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BookOpen,
  BriefcaseBusiness,
  CalendarRange,
  Ellipsis,
  Heart,
  HeartPulse,
  Moon,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Tag,
  Trash2,
  UsersRound,
} from "lucide-react";
import { v7 as uuid } from "uuid";
import type { Emotion, RecordItem, ToolAssignment, ToolSession } from "@/lib/types";
import { api } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import { EmotionGlyph } from "@/features/emotions/components/EmotionGlyph";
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
import { RecordEditForm } from "@/features/patient/emotional-history/components/RecordEditForm";

const historyCategoryIcons: Record<string, typeof Tag> = {
  WORK: BriefcaseBusiness,
  RELATIONSHIPS: Heart,
  FAMILY: UsersRound,
  HEALTH: HeartPulse,
  SLEEP: Moon,
  STUDY: BookOpen,
  LEISURE: Sun,
  OTHER: Ellipsis,
};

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
    {history && <div className={withStyles(viewStyles, "patient-history-filters")} role="group" aria-label="Filtrar registros do histórico">
      <label className={withStyles(viewStyles, "patient-history-filter")}>
        <CalendarRange size={18} aria-hidden="true" />
        <span><strong>Período</strong><select value={period} onChange={event => updateHistoryFilter(() => setPeriod(event.target.value))}>
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="all">Todo o período</option>
        </select></span>
      </label>
      <label className={withStyles(viewStyles, "patient-history-filter")}>
        <Activity size={18} aria-hidden="true" />
        <span><strong>Emoção</strong><select value={emotionFilter} onChange={event => updateHistoryFilter(() => setEmotionFilter(event.target.value))}>
          <option value="">Todas</option>{emotions.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></span>
      </label>
      <label className={withStyles(viewStyles, "patient-history-filter")}>
        <Tag size={18} aria-hidden="true" />
        <span><strong>Contexto</strong><select value={contextFilter} onChange={event => updateHistoryFilter(() => setContextFilter(event.target.value))}>
          <option value="">Todos</option>{Object.entries(contextLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></span>
      </label>
      <label className={withStyles(viewStyles, "patient-history-filter")}>
        <SlidersHorizontal size={18} aria-hidden="true" />
        <span><strong>Intensidade</strong><select value={intensityFilter} onChange={event => updateHistoryFilter(() => setIntensityFilter(event.target.value))}>
          <option value="">Todas</option>{[1,2,3,4,5].map(value => <option key={value} value={value}>{intensityLabels[value]} ({value}/5)</option>)}
        </select></span>
      </label>
      <button type="button" className={withStyles(viewStyles, "patient-history-clear")} onClick={resetHistoryFilters} disabled={!hasHistoryFilters}>
        <RotateCcw size={15} aria-hidden="true" /> Limpar filtros
      </button>
    </div>}
    <Resource {...result} loadingVariant="list">
      {error && <Message error>{error}</Message>}
      {!result.data?.length ? (
        <Empty
          title={history ? "Nenhum registro encontrado" : patientId ? "Ainda não há registros disponíveis" : compact ? "Nenhum registro recente" : "Ainda não há registros por aqui"}
          compact={compact}
          action={!patientId && !compact ? (
            <Button asChild>
              <Link href="/app/registro">Registrar emoção</Link>
            </Button>
          ) : undefined}
        >
          {history ? "Não há registros que correspondam aos filtros selecionados. Você pode modificar os filtros ou consultar todo o período."
            : patientId
            ? "Os registros compartilhados por este vínculo aparecerão aqui."
            : compact
              ? "Quando você registrar uma emoção, ela aparecerá neste resumo."
              : "Registre como você está se sentindo para começar a construir seu histórico."}
        </Empty>
      ) : (
        result.data.map((r) => {
          const recordEmotion = emotions.data?.find((item) => item.id === r.emotionId);
          const recordVariant = recordEmotion?.variants.find((item) => item.id === r.emotionVariantId);
          return (
            <article className={withStyles(viewStyles, `entry emotional-record ${patientId ? "professional-record" : "patient-record"} ${compact ? "is-compact" : ""} ${history ? "patient-history-record" : ""}`)} key={r.id}>
              {editing?.id === r.id ? (
                <RecordEditForm record={r} emotions={emotions.data || []} saving={saving} onCancel={() => setEditing(null)} onSubmit={(e) => update(r, e)} />
              ) : history ? (
                <div className={withStyles(viewStyles, "patient-history-record-grid")}>
                  <span className={withStyles(viewStyles, "record-emotion-icon")} style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                    <EmotionGlyph code={recordEmotion?.code || ""} />
                  </span>
                  <div className={withStyles(viewStyles, "patient-history-record-identity")}>
                    <h3>{recordEmotion?.name || "Registro emocional"}</h3>
                    {recordVariant && <span className={withStyles(viewStyles, "record-variant")}>{recordVariant.name}</span>}
                    <time dateTime={r.occurredAt}>{dateTime(r.occurredAt)}</time>
                  </div>
                  <div className={withStyles(viewStyles, "patient-history-record-context")}>
                    {!!r.contextTags?.length && <ul className={withStyles(viewStyles, "patient-history-context-tags")} aria-label="Áreas relacionadas">
                      {r.contextTags.map(code => {
                        const CategoryIcon = historyCategoryIcons[code] || Ellipsis;
                        return <li key={code}><CategoryIcon size={14} aria-hidden="true" /> {contextLabels[code] || code}</li>;
                      })}
                    </ul>}
                    {r.context && <p>{r.context}</p>}
                  </div>
                  <span className={withStyles(viewStyles, "intensity-badge")} aria-label={`Intensidade ${r.intensity} de 5: ${intensityLabels[r.intensity] || ""}`}>
                    <span>{intensityLabels[r.intensity] || "Intensidade"}</span><small>{r.intensity}/5</small>
                  </span>
                  <details className={withStyles(viewStyles, "entry-menu record-entry-menu")}>
                    <summary aria-label={`Ações do registro de ${recordEmotion?.name || "emoção"}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                    <div className={withStyles(viewStyles, "entry-menu-popover")}>
                      {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                      <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button>
                      <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                    </div>
                  </details>
                </div>
              ) : (
                <>
                  <div className={withStyles(viewStyles, "emotional-record-main")}>
                    <span className={withStyles(viewStyles, "record-emotion-icon")} style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                      <EmotionGlyph code={recordEmotion?.code || ""} />
                    </span>
                    <div className={withStyles(viewStyles, "emotional-record-copy")}>
                      <h3>{recordEmotion?.name || "Registro emocional"}</h3>
                      {recordVariant && <span className={withStyles(viewStyles, "record-variant")}>{recordVariant.name}</span>}
                      <small>{dateTime(r.occurredAt)}</small>
                    </div>
                    <span className={withStyles(viewStyles, "intensity-badge")} aria-label={`Intensidade ${r.intensity} de 5: ${intensityLabels[r.intensity] || ""}`}>
                      <span>{intensityLabels[r.intensity] || "Intensidade"}</span>
                      <small>{r.intensity}/5</small>
                    </span>
                  {!patientId && !compact && (
                    <details className={withStyles(viewStyles, "entry-menu record-entry-menu")}>
                      <summary aria-label="Ações do registro"><MoreHorizontal size={18} aria-hidden="true" /></summary>
                      <div className={withStyles(viewStyles, "entry-menu-popover")}>
                        {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                        <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                      </div>
                    </details>
                  )}
                  </div>
                  {!compact && r.context && (
                    <div className={withStyles(viewStyles, "record-context")}>
                      <span>Contexto</span>
                      <p>{r.context}</p>
                    </div>
                  )}

                </>
              )}
            </article>
          );
        })
      )}
      {!compact && (
        <Pager
          offset={offset}
          count={result.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
    {confirmation.dialog}
    </>
  );
}
