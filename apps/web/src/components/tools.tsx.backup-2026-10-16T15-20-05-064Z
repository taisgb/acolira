"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BookOpen, Clock, Play, RotateCcw, Save, Archive, MessageSquareText, ClipboardCheck, Layers3 } from "lucide-react";
import { remainingDraft } from "@/lib/tool-state";
import { initialValues, visibleSteps as runtimeSteps, mutation, stepValid, reconcile, fieldLabel, referenceOptions, toggleSelection, markerLabel, configuredTitle, patientDescription, timerSettings, formatAnswer, canReview, validValue } from "@/lib/tool-runtime";
import { ToolTimer, BodyMap, ToolPreview } from "./tool-components";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/utils";
import type {
  Emotion,
  Patient,
  ToolArtifact,
  ToolAssignment,
  ToolCatalogItem,
  ToolField,
  ToolSession,
  ToolSessionSummary,
} from "@/lib/types";
import { Button } from "./ui/button";
import { Card, Empty, ErrorText, Header, Message, Resource, Status, useConfirmDialog, useResource } from "./common";

// Memory only: preserves pending edits across SPA back/forward navigation.
const pendingSessionDrafts = new Map<string, Record<string, unknown>>();
const localDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";

function labelForStatus(status: string) {
  return status === "IN_PROGRESS" ? "Em andamento" : status === "COMPLETED" ? "Concluída" : status === "ABANDONED" ? "Encerrada" : status;
}

export function FieldEditor({
  field,
  value,
  onChange,
  emotions,
  context = {},
  disabled = false,
}: {
  field: ToolField;
  value: unknown;
  onChange: (value: unknown) => void;
  emotions?: Emotion[];
  context?: Record<string, unknown>;
  disabled?: boolean;
}) {
  if (field.kind === "text")
    return field.max > 220 ? (
      <textarea disabled={disabled} value={typeof value === "string" ? value : ""} maxLength={field.max} onChange={(e) => onChange(e.target.value)} />
    ) : (
      <input disabled={disabled} value={typeof value === "string" ? value : ""} maxLength={field.max} onChange={(e) => onChange(e.target.value)} />
    );
  if (field.kind === "number")
    return <input disabled={disabled} type="number" min={field.min} max={field.max} step={field.integer ? 1 : "any"} value={typeof value === "number" ? value : ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />;
  if (field.kind === "boolean")
    return (
      <label className="checkbox-label">
        <input disabled={disabled} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        Sim
      </label>
    );
  if (field.kind === "choice")
    return (
      <select disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Selecione</option>
        {field.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    );
  if (field.kind === "emotion")
    return (
      <select disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Selecione a emoção</option>
        {emotions?.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
    );
  if (field.kind === "date_time") {
    const v = typeof value === "string" ? localDateTime(value) : "";
    return <input disabled={disabled} type="datetime-local" value={v} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : undefined)} />;
  }
  if (field.kind === "reference") {
    const source = context[field.key];
    const options = referenceOptions(source);
    return <select disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}><option value="">Selecione</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const source = context[field.item.key];
    const options = referenceOptions(source);
    const current = Array.isArray(value) ? value : [];
    return <div className="stack compact-stack">{options.map((o) => <label className="checkbox-label" key={o.id}><input disabled={disabled} type="checkbox" checked={current.includes(o.id)} onChange={() => onChange(toggleSelection(current.map(String), o.id, field))} />{o.label}</label>)}</div>;
  }
  if (field.kind === "list" && field.item.kind === "choice") {
    const current = Array.isArray(value) ? value : [];
    return (
      <div className="stack compact-stack">
        {field.item.options.map((o) => (
          <label className="checkbox-label" key={o.id}>
            <input
              disabled={disabled}
              type="checkbox"
              checked={current.includes(o.id)}
              onChange={(e) => {
                if (!e.target.checked) { onChange(current.filter((x) => x !== o.id)); return; }
                if (field.exclusive?.includes(o.id)) { onChange([o.id]); return; }
                const withoutExclusive = current.filter((x) => !field.exclusive?.includes(String(x)));
                onChange([...withoutExclusive, o.id].slice(0, field.max));
              }}
            />
            {o.label}
          </label>
        ))}
      </div>
    );
  }
  if (field.kind === "list" && field.item.kind === "object") {
    const itemFields = field.item.fields;
    const current = Array.isArray(value) ? value as Record<string, unknown>[] : [];
    return (
      <div className="stack nested-field">
        {current.map((item, index) => (
          <div className="entry" key={String(item.id || index)}>
            <FieldEditor field={field.item} value={item} emotions={emotions} context={context} disabled={disabled} onChange={(next) => onChange(current.map((row, i) => i === index ? next as Record<string, unknown> : row))} />
            {!disabled && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(current.filter((_, i) => i !== index))}>Remover item</Button>}
          </div>
        ))}
        {!disabled && current.length < field.max && <Button type="button" variant="outline" size="sm" onClick={() => {
          const next: Record<string, unknown> = {};
          if (itemFields.some((f) => f.key === "id")) next.id = crypto.randomUUID();
          onChange([...current, next]);
        }}>Adicionar item</Button>}
      </div>
    );
  }
  if (field.kind === "object") {
    const current = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return (
      <div className="stack nested-field">
        {field.fields.filter((f) => f.key !== "id").map((f) => (
          <label key={f.key}>
            {(f.key === "partA" || f.key === "partB") ? String(context[f.key] || fieldLabel(f.key)) : fieldLabel(f.key)} {f.required && <span aria-hidden="true">*</span>}
            <FieldEditor
              field={f.field}
              value={current[f.key]}
              emotions={f.key === "secondary" ? emotions?.filter(e => e.id !== current.primary) : emotions}
              context={context}
              disabled={disabled}
              onChange={(next) => { const result = { ...current, [f.key]: next }; if (f.key === "primary" && Array.isArray(result.secondary)) result.secondary = result.secondary.filter(v => v !== next); if (next === undefined || (!f.required && next === "")) delete result[f.key]; onChange(result); }}
            />
          </label>
        ))}
      </div>
    );
  }
  if (field.kind === "list") {
    const current = Array.isArray(value) ? value : [];
    return <div className="stack nested-field">
      {current.length === 0 && <p className="hint">Nenhum item adicionado.</p>}
      {current.map((item, index) => <fieldset className="entry" key={index}>
        <legend>Item {index + 1}</legend>
        <FieldEditor field={field.item} value={item} onChange={(next) => onChange(current.map((old, i) => i === index ? next : old))} emotions={emotions} context={context} disabled={disabled} />
        {!disabled && <Button type="button" variant="ghost" onClick={() => onChange(current.filter((_, i) => i !== index))}>Remover item {index + 1}</Button>}
      </fieldset>)}
      {!disabled && current.length < field.max && <Button type="button" variant="outline" aria-label="Adicionar item" onClick={() => onChange([...current, null])}>Adicionar item</Button>}
    </div>;
  }
  return <Message error>Este campo não pôde ser apresentado. Atualize a página ou procure o suporte.</Message>;
}

export function PatientTools() {
  const self = useResource<ToolCatalogItem[]>("/tools/self-guided");
  const assignments = useResource<ToolAssignment[]>("/me/tool-assignments?limit=50&offset=0");
  const sessions = useResource<ToolSessionSummary[]>("/me/tool-sessions?limit=50&offset=0");
  const artifacts = useResource<ToolArtifact[]>("/me/tool-artifacts?limit=50&offset=0");
  const [tab, setTab] = useState<"tools" | "sessions" | "artifacts">("tools");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const router = useRouter();

  async function start(toolVersionId: string, assignmentId?: string) {
    setBusy(toolVersionId);
    setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", "POST", {
        toolVersionId,
        assignmentId: assignmentId || null,
      }, { "idempotency-key": crypto.randomUUID() });
      router.push(`/app/ferramentas/sessoes/${session.id}`);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="patient-tools-page">
      <Header
        eyebrow="FERRAMENTAS"
        title="Práticas e atividades"
        description="Escolha uma prática para este momento ou retome algo que já começou."
      />

      <div
        className="tabs patient-tool-tabs"
        role="tablist"
        tabIndex={-1}
        aria-label="Seções das ferramentas"
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
          const currentIndex = tabs.findIndex((item) => item === document.activeElement);
          if (currentIndex < 0 || !tabs.length) return;
          event.preventDefault();
          const nextIndex = event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : event.key === "ArrowRight"
                ? (currentIndex + 1) % tabs.length
                : (currentIndex - 1 + tabs.length) % tabs.length;
          tabs[nextIndex]?.focus();
          tabs[nextIndex]?.click();
        }}
      >
        <Button id="patient-tools-tab-tools" role="tab" aria-controls="patient-tools-panel-tools" aria-selected={tab === "tools"} tabIndex={tab === "tools" ? 0 : -1} variant="ghost" className={tab === "tools" ? "tab-active" : ""} onClick={() => setTab("tools")}>Disponíveis</Button>
        <Button id="patient-tools-tab-sessions" role="tab" aria-controls="patient-tools-panel-sessions" aria-selected={tab === "sessions"} tabIndex={tab === "sessions" ? 0 : -1} variant="ghost" className={tab === "sessions" ? "tab-active" : ""} onClick={() => setTab("sessions")}>Minhas atividades</Button>
        <Button id="patient-tools-tab-artifacts" role="tab" aria-controls="patient-tools-panel-artifacts" aria-selected={tab === "artifacts"} tabIndex={tab === "artifacts" ? 0 : -1} variant="ghost" className={tab === "artifacts" ? "tab-active" : ""} onClick={() => setTab("artifacts")}>Cartões</Button>
      </div>

      {error && <Message error>{error}</Message>}

      {tab === "tools" && (
        <div className="patient-tools-sections" id="patient-tools-panel-tools" role="tabpanel" aria-labelledby="patient-tools-tab-tools">
          <section className="patient-tool-section" aria-labelledby="assigned-tools-title">
            <div className="patient-tool-section-heading">
              <div>
                <div className="eyebrow">INDICADAS PARA VOCÊ</div>
                <h2 id="assigned-tools-title">Atividades indicadas</h2>
              </div>
              <p>Quando o profissional indicar uma atividade, ela ficará organizada aqui.</p>
            </div>
            <Resource {...assignments} loadingVariant="list">
              {!assignments.data?.length ? (
                <Empty title="Nenhuma atividade indicada">Quando houver uma indicação, ela aparecerá aqui.</Empty>
              ) : (
                <div className="assigned-tools-list">
                  {assignments.data.map((a) => (
                    <article className="assigned-tool-item" key={a.id}>
                      <div className="assigned-tool-main">
                        <span className="tool-catalog-icon assigned-tool-icon" aria-hidden="true"><ClipboardCheck size={18} /></span>
                        <div className="assigned-tool-copy">
                          <div className="assigned-tool-heading"><strong>{a.toolName || "Atividade indicada"}</strong><Status value={a.status} /></div>
                          {a.customInstruction && <p className="assigned-tool-guidance">{a.customInstruction}</p>}
                          <small>Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</small>
                        </div>
                      </div>
                      {a.status === "ACTIVE" && (
                        <Button disabled={busy === a.toolVersionId} onClick={() => start(a.toolVersionId, a.id)} className="tool-start-action">
                          <Play /> Iniciar atividade
                        </Button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </Resource>
          </section>


          <section className="patient-tool-section" aria-labelledby="self-guided-tools-title">
            <div className="patient-tool-section-heading">
              <div>
                <div className="eyebrow">PARA USAR QUANDO QUISER</div>
                <h2 id="self-guided-tools-title">Práticas autoguiadas</h2>
              </div>
              <p>Exercícios breves de autorregulação que você pode iniciar por conta própria.</p>
            </div>
            <Resource {...self} loadingVariant="list">
              {self.data?.length === 0 ? (
                <Empty title="Nenhuma prática disponível">As práticas disponíveis para sua conta aparecerão aqui.</Empty>
              ) : (
                <div className="tool-catalog-grid">
                  {self.data?.map((tool) => (
                    <article className="tool-catalog-item" key={tool.id}>
                      <span className="tool-catalog-icon" aria-hidden="true"><BookOpen size={20} /></span>
                      <div className="tool-catalog-copy">
                        <h3>{tool.definition.name}</h3>
                        <p>{tool.definition.description}</p>
                      </div>
                      <small><Clock size={13} className="inline" /> {tool.definition.estimatedDuration}</small>
                      <Button disabled={busy === tool.toolVersionId} onClick={() => start(tool.toolVersionId)}>
                        <Play /> Iniciar
                      </Button>
                    </article>
                  ))}
                </div>
              )}
            </Resource>
          </section>

        </div>
      )}

      {tab === "sessions" && (
        <section className="patient-tool-section" id="patient-tools-panel-sessions" role="tabpanel" aria-labelledby="patient-tools-tab-sessions">
          <div className="patient-tool-section-heading">
            <div>
              <div className="eyebrow">SEU PROGRESSO</div>
              <h2 id="patient-tool-sessions-title">Minhas atividades</h2>
            </div>
            <p>Retome atividades em andamento ou consulte as que já foram concluídas.</p>
          </div>
          <Resource {...sessions} loadingVariant="list">
            {!sessions.data?.length ? (
              <Empty title="Nenhuma atividade iniciada">Suas atividades em andamento e concluídas aparecerão aqui.</Empty>
            ) : (
              <div className="patient-tool-session-list">
                {sessions.data.map((session) => (
                  <Link className="patient-tool-session-row" href={`/app/ferramentas/sessoes/${session.id}`} key={session.id}>
                    <span className="tool-catalog-icon" aria-hidden="true"><RotateCcw size={17} /></span>
                    <div><strong>{session.toolName || "Atividade"} · {labelForStatus(session.status)}</strong><small>Iniciada em {dateTime(session.startedAt)}</small></div>
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </Resource>
        </section>
      )}

      {tab === "artifacts" && (
        <div id="patient-tools-panel-artifacts" role="tabpanel" aria-labelledby="patient-tools-tab-artifacts">
          <ArtifactsList resource={artifacts} canArchive />
        </div>
      )}
    </div>
  );
}

export function ToolSessionView({ id, readOnly = false }: { id: string; readOnly?: boolean }) {
  const session = useResource<ToolSession>(`/tool-sessions/${id}`);
  const emotions = useResource<Emotion[]>("/emotions");
  const [stepIndex, setStepIndex] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const actionRef = useRef(false);
  const draftRef = useRef<Record<string, unknown>>(readOnly ? {} : pendingSessionDrafts.get(id) || {});
  const [draft, updateDraft] = useState<Record<string, unknown>>(draftRef.current);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const confirmation = useConfirmDialog();
  const router = useRouter();

  const values = useMemo(() => {
    const base = session.data ? initialValues(session.data) : {};
    return session.data ? reconcile(session.data.definition, { ...base, ...draft }, session.data.configuration, session.data.phase, session.data.sourceEmotionalRecordId, session.data.sourceContext?.status === "AVAILABLE") : {};
  }, [session.data, draft]);

  function setDraft(update: (old: Record<string, unknown>) => Record<string, unknown>) {
    draftRef.current = update(draftRef.current);
    if (!readOnly) { if (Object.keys(draftRef.current).length) pendingSessionDrafts.set(id, draftRef.current); else pendingSessionDrafts.delete(id); }
    updateDraft(draftRef.current);
  }
  const visibleSteps = session.data && readOnly && session.data.sourceContext?.status === "UNAVAILABLE" ? session.data.definition.steps.filter(s => session.data!.answers.some(a => a.key === s.key)) : session.data ? runtimeSteps(session.data.definition, values, session.data.configuration, session.data.phase, session.data.sourceEmotionalRecordId, session.data.sourceContext?.status === "AVAILABLE") : [];
  const currentIndex = Math.min(stepIndex, Math.max(0, visibleSteps.length - 1));
  function validatePending(steps = visibleSteps) {
    if (!session.data) return false;
    const pending = steps.find(s => s.config.answer && (s.required || values[s.key] !== undefined) && !stepValid(s, values[s.key], values, session.data!.configuration, session.data!.artifactContent || {}, new Set(emotions.data?.map(e => e.id))));
    if (!pending) return true;
    const index = visibleSteps.findIndex(s => s.key === pending.key);
    if (index >= 0) setStepIndex(index);
    setError(`Revise a resposta de “${configuredTitle(session.data.definition, pending, session.data.configuration)}”. Você pode salvar como rascunho e continuar depois.`);
    return false;
  }
  async function leave() {
    if (actionRef.current) return;
    if (!readOnly && session.data?.status === "IN_PROGRESS") {
      actionRef.current = true; setBusy(true);
      try { if (!await persist()) return; } catch (e) { setError(ErrorText(e)); return; }
      finally { actionRef.current = false; setBusy(false); }
    }
    router.push(readOnly ? "/app/pacientes" : "/app/ferramentas");
  }
  useEffect(() => {
    if (!Object.keys(draft).length || readOnly) return;
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const navigate = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest?.("a[href]");
      if (link && !window.confirm("Há alterações pendentes. Sair sem salvar este rascunho?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload); document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); };
  }, [draft, readOnly]);
  async function persist(phase?: string) {
    if (!session.data) return null;
    const snapshot = draftRef.current;
    const saved = await api<ToolSession>(`/tool-sessions/${id}`, "PATCH", {
      revision: session.data.revision,
      ...mutation(session.data.definition, values, session.data.configuration, phase || session.data.phase, session.data.answers, session.data.sourceEmotionalRecordId, session.data.sourceContext?.status === "AVAILABLE", session.data.artifactContent || {}),
      ...(phase ? { phase } : {}),
    }, { "idempotency-key": crypto.randomUUID() });
    session.replace(saved);
    setDraft(current => remainingDraft(current, snapshot));
    return saved;
  }
  async function save(complete = false) {
    if (!session.data || actionRef.current) return;
    if (complete && !validatePending()) return;
    actionRef.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await persist();
      if (!saved) return;
      if (complete && Object.keys(draftRef.current).length) {
        setMessage("Progresso salvo. Há alterações mais recentes pendentes; salve antes de concluir."); return;
      }
      if (complete) {
        setFinalizing(true);
        const closed = await api<ToolSession>(`/tool-sessions/${id}/complete`, "POST", { revision: saved.revision }, { "idempotency-key": crypto.randomUUID() });
        session.replace(closed);
      }
      setMessage(complete ? "Atividade concluída." : "Progresso salvo.");
    } catch (e) { setError(ErrorText(e)); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }
  async function abandon() {
    if (!session.data || actionRef.current) return;
    if (!(await confirmation.confirm({
      title: "Encerrar atividade?",
      description: "A atividade será encerrada sem conclusão. O progresso já salvo será preservado.",
      confirmLabel: "Encerrar sem concluir",
      destructive: true,
    }))) return;
    actionRef.current = true; setBusy(true); setError("");
    try {
      const saved = await persist();
      if (!saved || Object.keys(draftRef.current).length) { setMessage("Há alterações pendentes. Salve antes de encerrar."); return; }
      setFinalizing(true);
      const closed = await api<ToolSession>(`/tool-sessions/${id}`, "PATCH", { revision: saved.revision, answers: [], status: "ABANDONED" }, { "idempotency-key": crypto.randomUUID() });
      session.replace(closed); setMessage("Atividade encerrada sem conclusão.");
    } catch (e) { setError(ErrorText(e)); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }
  async function changePhase(phase: string) {
    if (!session.data || phase === session.data.phase || actionRef.current) return;
    if (phase === "REVIEW" && !validatePending()) return;
    if (phase === "PLAN" && !(await confirmation.confirm({ title: "Ajustar plano?", description: "O plano ficará editável. As respostas da revisão atual serão limpas ao salvar o ajuste.", confirmLabel: "Ajustar plano" }))) return;
    actionRef.current = true; setFinalizing(true); setBusy(true); setError(""); setMessage("");
    try { await persist(phase); setStepIndex(0); setMessage("Etapa atualizada. Alterações posteriores ao envio permanecem pendentes."); }
    catch (e) { setError(ErrorText(e)); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }
  async function sendFeedback(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!feedback) return;
    setBusy(true); setError("");
    try {
      const form = new FormData(e.currentTarget);
      await api(`/tool-sessions/${id}/feedback`, "PUT", { rating: feedback, comment: session.data?.definition.category === "SELF_GUIDED" ? null : String(form.get("comment") || "") || null });
      setMessage("Feedback enviado.");
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Button variant="ghost" disabled={busy} onClick={leave}><ArrowRight className="back-icon" size={14} /> Voltar</Button>
      <Resource {...session}>
        {session.data && (
          <>
            <Header
              eyebrow={readOnly ? "ATIVIDADE DO PACIENTE" : "ATIVIDADE"}
              title={session.data.definition.name}
              description={readOnly ? `${session.data.definition.estimatedDuration} · visualização do acompanhamento` : session.data.definition.estimatedDuration}
            />
            {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).length > 1 && (
              <div className="tabs">
                {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).map((phase) => (
                  <Button key={phase} variant={session.data?.phase === phase ? "default" : "ghost"} disabled={readOnly || busy || session.data?.status !== "IN_PROGRESS" || (phase === "REVIEW" && !canReview(session.data.definition, values, session.data.configuration))} onClick={() => changePhase(phase)}>{phase === "MAIN" ? "Atividade" : phase === "PLAN" ? (session.data?.phase === "REVIEW" ? "Ajustar plano" : "Plano") : phase === "REVIEW" ? "Registrar tentativa" : phase}</Button>
                ))}
              </div>
            )}
            {session.data.definition.version === "1.0" && <Message>Esta sessão usa a versão anterior da ferramenta. As respostas e escalas originais foram preservadas.</Message>}
            {session.data.phase === "REVIEW" && <Card><h2>Plano salvo</h2><dl className="artifact-fields">{session.data.definition.steps.filter(s => (s.config.phase === "PLAN" || (session.data!.definition.version === "1.0" && s.order < (session.data!.definition.code === "DBT-002" ? 10 : 9))) && values[s.key] !== undefined).map(s => <div key={s.id}><dt>{s.title}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{formatAnswer(s.config.answer, values[s.key], { ...session.data!.configuration, ...values }, emotions.data || [])}</dd></div>)}</dl></Card>}
            {session.data.sourceContext?.status === "UNAVAILABLE" && <Message>O registro de origem está indisponível. Na versão 1.1, preencha o contexto e a intensidade inicial desta prática separadamente.</Message>}
            {session.data.definition.code === "GES-003" && <Message>Você pode interromper a reflexão sem produzir uma síntese. Observe o ambiente e retome o apoio combinado no acompanhamento.</Message>}
            {session.data.customInstruction && <Message><strong>Orientação do profissional:</strong> {session.data.customInstruction}</Message>}
            {session.data.sourceContext?.status === "AVAILABLE" && (
              <section className="tool-source-context" aria-label="Contexto do registro emocional">
                <div>
                  <div className="eyebrow">CONTEXTO DO REGISTRO</div>
                  <h3>Registro emocional relacionado</h3>
                </div>
                <div className="tool-source-context-value">
                  <span>Intensidade</span>
                  <strong>{session.data.sourceContext.intensity}/5</strong>
                </div>
                {session.data.sourceContext.context && <p>{session.data.sourceContext.context}</p>}
              </section>
            )}
            {message && <Message>{message}</Message>}
            {error && <Message error>{error}</Message>}
            <div className="tool-progress-block" role="status" aria-live="polite">
              <div className="tool-progress-copy">
                <span>Etapa {currentIndex + 1} de {Math.max(1, visibleSteps.length)}</span>
                <small>{Object.keys(draft).length ? "Alterações ainda não salvas" : "Progresso salvo"}</small>
              </div>
              <progress className="tool-session-progress" aria-label="Progresso da atividade" value={currentIndex + 1} max={Math.max(1, visibleSteps.length)} />
            </div>
            <div className="stack tool-session-step">
              {visibleSteps.slice(currentIndex, currentIndex + 1)
                .map((step) => (
                  <Card key={step.id} className="tool-focus-card tool-session-focus-card">
                    <div className="eyebrow">ETAPA {currentIndex + 1}</div>
                    <h2>{configuredTitle(session.data!.definition, step, session.data!.configuration)}</h2>
                    {patientDescription(step) && <p className="hint tool-step-description">{patientDescription(step)}</p>}
                    {step.type === "source_context" && <p className="hint">As informações acima vêm do registro emocional autorizado e são somente leitura.</p>}
                    {timerSettings(step, values, session.data!.configuration).seconds.length > 0 && <ToolTimer key={`${step.id}:${timerSettings(step, values, session.data!.configuration).seconds.join(",")}`} {...timerSettings(step, values, session.data!.configuration)} disabled={readOnly || busy || session.data?.status !== "IN_PROGRESS"} />}
                    <ToolPreview step={step} session={session.data!} values={values} emotions={emotions.data || []} />
                    {step.config.answer && (
                      <div className="tool-step-field">
                        {step.config.repeatBy && Array.isArray(values[step.config.repeatBy]) ? (
                          <div className="stack nested-field">
                            {(values[step.config.repeatBy] as unknown[]).map((marker, index) => {
                              const markerId = typeof marker === "string" ? marker : marker && typeof marker === "object" ? String((marker as Record<string, unknown>).id || index) : String(index);
                              const caption = typeof marker === "string" ? marker : marker && typeof marker === "object" ? markerLabel(marker, index) : `Item ${index + 1}`;
                              const mapped = values[step.key] && typeof values[step.key] === "object" && !Array.isArray(values[step.key]) ? values[step.key] as Record<string, unknown> : {};
                              return <fieldset key={markerId}><legend>{caption}</legend><FieldEditor field={step.config.answer!} value={mapped[markerId]} emotions={emotions.data || undefined} context={values} disabled={readOnly || finalizing || session.data?.status !== "IN_PROGRESS"} onChange={(value) => { const next = { ...mapped, [markerId]: value }; if (value === undefined || (!step.required && value === "")) delete next[markerId]; setDraft(old => ({ ...old, [step.key]: next })); }} /></fieldset>;
                            })}
                          </div>
                        ) : (
                          step.type === "body_map" ? <BodyMap value={values[step.key]} config={session.data!.configuration} disabled={readOnly || busy || session.data?.status !== "IN_PROGRESS"} onChange={value => setDraft(old => reconcile(session.data!.definition, { ...values, ...old, [step.key]: !step.required && value === "" ? undefined : value }, session.data!.configuration, session.data!.phase, session.data!.sourceEmotionalRecordId, session.data!.sourceContext?.status === "AVAILABLE"))} /> : <FieldEditor
                            field={step.config.answer}
                            value={values[step.key]}
                            emotions={emotions.data || undefined}
                            context={{ ...session.data!.configuration, ...(session.data!.artifactContent || {}), ...values }}
                            disabled={readOnly || finalizing || session.data?.status !== "IN_PROGRESS"}
                            onChange={(value) => setDraft((old) => reconcile(session.data!.definition, { ...values, ...old, [step.key]: !step.required && value === "" ? undefined : value }, session.data!.configuration, session.data!.phase, session.data!.sourceEmotionalRecordId, session.data!.sourceContext?.status === "AVAILABLE"))}
                          />
                        )}
                      </div>
                    )}
                  </Card>
                ))}
            </div>
            <div className="row tool-step-navigation">
              <Button variant="outline" disabled={currentIndex === 0} onClick={() => setStepIndex(currentIndex - 1)}>Anterior</Button>
              <Button disabled={currentIndex >= visibleSteps.length - 1} onClick={() => { if (readOnly || session.data?.status !== "IN_PROGRESS" || validatePending(visibleSteps.slice(currentIndex, currentIndex + 1))) setStepIndex(currentIndex + 1); }}>Próxima etapa</Button>
            </div>
            {!readOnly && session.data.status === "IN_PROGRESS" && (
              <div className="row tool-session-actions">
                <Button variant="outline" disabled={busy} onClick={() => save(false)}><Save /> Salvar progresso</Button>
                {currentIndex === visibleSteps.length - 1 && (session.data.phase !== "PLAN" || session.data.definition.code === "DBT-002" && (values["05"] !== "nao" || values["05F"] !== "nao-ou-desproporcional" || values["06"] !== "provavelmente-nao" || session.data.configuration.reviewEnabled !== true)) && <Button disabled={busy} onClick={() => save(true)}>Concluir atividade</Button>}
                {session.data.phase === "PLAN" && <><Button variant="outline" disabled={busy} onClick={leave}>Salvar plano e sair</Button>{(session.data.definition.code !== "DBT-002" || session.data.configuration.reviewEnabled === true && values["05"] === "nao" && (session.data.definition.version === "1.0" || values["05F"] === "nao-ou-desproporcional") && values["06"] === "provavelmente-nao") && <Button disabled={busy} onClick={() => changePhase("REVIEW")}>Registrar tentativa</Button>}</>}
                <Button variant="ghost" disabled={busy} onClick={abandon}>Encerrar sem concluir</Button>
              </div>
            )}
            {session.data.status === "COMPLETED" && (
              <div className="tool-feedback"><Card>
                <h2>{readOnly ? "Avaliação profissional da atividade" : "Como foi realizar esta atividade?"}</h2>
                {readOnly && <p className="hint">Este feedback descreve a utilidade percebida da atividade e não representa medida de eficácia clínica.</p>}
                <form className="stack tool-feedback-form" onSubmit={sendFeedback}>
                  <label>Resposta
                    <select value={feedback} onChange={(e) => setFeedback(e.target.value)} required>
                      <option value="">Selecione</option>
                      {readOnly ? <>
                        <option value="USEFUL">Útil</option>
                        <option value="PARTIALLY_USEFUL">Parcialmente útil</option>
                        <option value="NOT_USEFUL">Não útil</option>
                      </> : <>
                        <option value="EASY">Fácil de realizar</option>
                        <option value="NEUTRAL">Neutra</option>
                        <option value="DIFFICULT">Difícil de realizar</option>
                      </>}
                    </select>
                  </label>
                  {session.data.definition.category !== "SELF_GUIDED" && <label>Comentário opcional<textarea name="comment" maxLength={500} /></label>}
                  <Button disabled={busy}><MessageSquareText /> Enviar feedback</Button>
                </form>
              </Card></div>
            )}
          </>
        )}
      </Resource>
      {confirmation.dialog}
    </>
  );
}

export function ProfessionalPatientTools({ patientId }: { patientId: string }) {
  const assignments = useResource<ToolAssignment[]>(`/psychologist/patients/${patientId}/tool-assignments?limit=50&offset=0`);
  const sessions = useResource<ToolSessionSummary[]>(`/psychologist/patients/${patientId}/tool-sessions?limit=50&offset=0`);
  const artifacts = useResource<ToolArtifact[]>(`/psychologist/patients/${patientId}/tool-artifacts?limit=50&offset=0`);
  const [error, setError] = useState("");
  const confirmation = useConfirmDialog();
  async function cancel(id: string) {
    if (!(await confirmation.confirm({
      title: "Cancelar indicação?",
      description: "A indicação deixará de ficar ativa para este paciente.",
      confirmLabel: "Cancelar indicação",
      destructive: true,
    }))) return;
    try { await api(`/tool-assignments/${id}`, "PATCH", { status: "CANCELLED" }); assignments.reload(); }
    catch (e) { setError(ErrorText(e)); }
  }
  async function edit(a: ToolAssignment, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await api(`/tool-assignments/${a.id}`, "PATCH", {
        customInstruction: String(form.get("customInstruction") || "").trim() || null,
        availableFrom: form.get("availableFrom") ? new Date(String(form.get("availableFrom"))).toISOString() : a.availableFrom,
        availableUntil: form.get("availableUntil") ? new Date(String(form.get("availableUntil"))).toISOString() : null,
        allowReuse: form.get("allowReuse") === "on",
      });
      assignments.reload();
    } catch (e) { setError(ErrorText(e)); }
  }
  return (
    <div className="professional-tools-view">
      {error && <Message error>{error}</Message>}

      <section className="professional-tool-section" aria-labelledby="professional-assigned-tools-title">
        <div className="professional-tool-section-heading">
          <div>
            <div className="eyebrow">INDICAÇÕES</div>
            <h2 id="professional-assigned-tools-title">Ferramentas indicadas</h2>
            <p>Gerencie atividades indicadas e as orientações associadas a este acompanhamento.</p>
          </div>
          <Button asChild variant="outline"><Link href="/app/biblioteca">Indicar ferramenta</Link></Button>
        </div>
        <Resource {...assignments} loadingVariant="list">
          {!assignments.data?.length ? <Empty title="Nenhuma indicação ativa">Use a Biblioteca Terapêutica para indicar uma atividade.</Empty> : (
            <div className="professional-assignment-list">
              {assignments.data.map((a) => (
                <article className="professional-assignment-item" key={a.id}>
                  <div className="professional-assignment-main">
                    <span className="professional-tool-icon" aria-hidden="true"><ClipboardCheck size={18} /></span>
                    <div>
                      <div className="row professional-assignment-title"><strong>{a.toolName || "Atividade indicada"}</strong><Status value={a.status} /></div>
                      {a.customInstruction && <p className="professional-assignment-guidance">{a.customInstruction}</p>}
                      <small>Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""} · {a.allowReuse ? "pode ser reutilizada" : "uso único"}</small>
                    </div>
                  </div>
                  {a.status === "ACTIVE" && (
                    <div className="professional-assignment-actions">
                      <details className="assignment-details">
                        <summary className="text-link">Editar indicação</summary>
                        <form className="stack assignment-edit-form" onSubmit={(e) => edit(a, e)}>
                          <label>Orientação<textarea name="customInstruction" defaultValue={a.customInstruction || ""} maxLength={500} /></label>
                          <div className="grid-two">
                            <label>Disponível a partir de<input name="availableFrom" type="datetime-local" defaultValue={localDateTime(a.availableFrom)} required /></label>
                            <label>Disponível até<input name="availableUntil" type="datetime-local" defaultValue={localDateTime(a.availableUntil)} /></label>
                          </div>
                          <label className="checkbox-label"><input name="allowReuse" type="checkbox" defaultChecked={a.allowReuse} /> Permitir reutilização</label>
                          <Button variant="outline" size="sm">Salvar indicação</Button>
                        </form>
                      </details>
                      <Button variant="ghost" size="sm" onClick={() => cancel(a.id)}>Cancelar indicação</Button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </Resource>
      </section>

      <section className="professional-tool-section" aria-labelledby="professional-tool-sessions-title">
        <div className="professional-tool-section-heading">
          <div>
            <div className="eyebrow">ATIVIDADE</div>
            <h2 id="professional-tool-sessions-title">Atividades iniciadas</h2>
            <p>Consulte atividades em andamento ou concluídas pelo paciente.</p>
          </div>
        </div>
        <Resource {...sessions} loadingVariant="list">
          {!sessions.data?.length ? <Empty title="Nenhuma atividade iniciada">Quando o paciente iniciar uma atividade, ela aparecerá aqui.</Empty> : (
            <div className="professional-tool-session-list">
              {sessions.data.map((session) => (
                <Link href={`/app/ferramentas/sessoes/${session.id}?professional=1`} className="professional-tool-session-row" key={session.id}>
                  <span className="professional-tool-icon" aria-hidden="true"><Play size={16} /></span>
                  <div><strong>{session.toolName || "Atividade"} · {labelForStatus(session.status)}</strong><small>Iniciada em {dateTime(session.startedAt)}</small></div>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </Resource>
      </section>

      <ArtifactsList resource={artifacts} />
      {confirmation.dialog}
    </div>
  );
}

function renderArtifactValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return <span className="artifact-empty-value">—</span>;
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    if (!value.length) return <span className="artifact-empty-value">—</span>;
    return <ul className="artifact-value-list">{value.map((item, index) => <li key={index}>{renderArtifactValue(item)}</li>)}</ul>;
  }
  if (typeof value === "object") {
    return (
      <dl className="artifact-nested-fields">
        {Object.entries(value as Record<string, unknown>).filter(([key]) => key !== "id").map(([key, nested]) => (
          <div key={key}><dt>{fieldLabel(key)}</dt><dd>{renderArtifactValue(nested)}</dd></div>
        ))}
      </dl>
    );
  }
  return String(value);
}

function ArtifactContent({ content }: { content: Record<string, unknown> | null }) {
  const entries = Object.entries(content || {});
  if (!entries.length) return <p className="hint">Este material não possui conteúdo adicional para exibição.</p>;
  return (
    <dl className="artifact-fields">
      {entries.map(([key, value]) => (
        <div key={key}><dt>{fieldLabel(key)}</dt><dd>{renderArtifactValue(value)}</dd></div>
      ))}
    </dl>
  );
}

function ArtifactsList({ resource, canArchive = false }: { resource: { data: ToolArtifact[] | null; error: string; loading: boolean; reload: () => void }; canArchive?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const router = useRouter();
  async function archive(id: string) {
    try { await api(`/tool-artifacts/${id}/archive`, "POST"); resource.reload(); }
    catch (e) { setError(ErrorText(e)); }
  }
  async function startFromArtifact(a: ToolArtifact, replace = false) {
    setBusy(a.id + (replace ? ":replace" : ":use")); setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", "POST", {
        toolVersionId: a.session.toolVersionId,
        assignmentId: a.session.assignmentId,
        ...(replace ? { replaceArtifactId: a.id } : { artifactVersionId: a.versionId }),
      }, { "idempotency-key": crypto.randomUUID() });
      router.push(`/app/ferramentas/sessoes/${session.id}`);
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(""); }
  }
  return (
    <section className="tool-artifacts-section" aria-labelledby="tool-artifacts-title">
      <div className="professional-tool-section-heading tool-artifacts-heading">
        <div>
          <div className="eyebrow">MATERIAIS</div>
          <h2 id="tool-artifacts-title">Cartões e materiais salvos</h2>
          <p>Conteúdos gerados pelas ferramentas para consulta posterior.</p>
        </div>
        <Layers3 size={19} aria-hidden="true" />
      </div>
      {error && <Message error>{error}</Message>}
      <Resource {...resource} loadingVariant="list">
        {!resource.data?.length ? <Empty title="Nenhum material salvo">Algumas ferramentas podem gerar materiais para consulta posterior.</Empty> : (
          <div className="artifact-list">
            {resource.data.map((a) => (
              <article className="artifact-item" key={a.id}>
                <div className="artifact-item-heading">
                  <div><strong>{a.session.definition.name}</strong><small>Material salvo</small></div>
                  <Status value={a.status} />
                </div>
                <ArtifactContent content={a.session.artifactContent} />
                {canArchive && a.status === "ACTIVE" && (
                  <div className="artifact-actions">
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a)}><Play /> Usar material</Button>
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a, true)}>Criar nova versão</Button>
                    <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => archive(a.id)}><Archive /> Arquivar</Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Resource>
    </section>
  );
}

export function ToolAssignmentForm({ tool, onDone }: { tool: ToolCatalogItem; onDone: (saved: boolean) => void }) {
  const patients = useResource<Patient[]>("/psychologist/patients?limit=100&offset=0");
  const [patientId, setPatientId] = useState("");
  const [configuration, setConfiguration] = useState<Record<string, unknown>>({ ...tool.definition.defaults });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!patientId) return;
    const pending = tool.definition.assignmentFields.find(f => (f.required || configuration[f.key] !== undefined) && !validValue(f.field, configuration[f.key], configuration));
    if (pending) { setError(`Revise a configuração “${fieldLabel(pending.key)}” antes de indicar.`); return; }
    if (tool.definition.rules.requiresGuidance && configuration.priorGuidanceConfirmed !== true) { setError("Confirme que a orientação prévia foi realizada com o paciente."); return; }
    if (tool.definition.rules.requiresContentReview && configuration.contentReviewConfirmed !== true) { setError("Revise o conteúdo desta adaptação e confirme as condições de uso antes da indicação."); return; }
    const form = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      await api(`/psychologist/patients/${patientId}/tool-assignments`, "POST", {
        toolVersionId: tool.toolVersionId,
        customInstruction: String(form.get("customInstruction") || "") || null,
        configuration,
        availableFrom: form.get("availableFrom") ? new Date(String(form.get("availableFrom"))).toISOString() : new Date().toISOString(),
        availableUntil: form.get("availableUntil") ? new Date(String(form.get("availableUntil"))).toISOString() : null,
        allowReuse: form.get("allowReuse") === "on",
      }, { "idempotency-key": crypto.randomUUID() });
      onDone(true);
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(false); }
  }
  return (
    <Card>
      <h2>Indicar {tool.definition.name}</h2>
      {tool.definition.rules.requiresGuidance && <Message>Combine o uso desta atividade com o paciente antes da indicação.</Message>}
      {tool.definition.rules.requiresContentReview && <Message>Esta adaptação exige revisão do conteúdo e das condições de uso pela profissional responsável.</Message>}
      <p className="hint">A atividade ficará disponível apenas ao paciente selecionado e dentro do vínculo autorizado.</p>
      {error && <Message error>{error}</Message>}
      <Resource {...patients} loadingVariant="list">
        <form className="stack assignment-create-form" onSubmit={submit}>
          <label>Paciente<select value={patientId} onChange={(e) => setPatientId(e.target.value)} required><option value="">Selecione</option>{patients.data?.map((p) => <option value={p.id} key={p.id}>{p.displayName}</option>)}</select></label>
          {tool.definition.assignmentFields.map((f) => (
            <fieldset key={f.key}><legend>{fieldLabel(f.key)}{f.required ? " *" : ""}</legend><FieldEditor field={f.field} value={configuration[f.key]} context={configuration} onChange={(value) => setConfiguration((old) => ({ ...old, [f.key]: value }))} /></fieldset>
          ))}
          <label>{tool.definition.rules.firstAssignmentInstruction ? "Orientação (obrigatória na primeira indicação)" : "Orientação opcional"}<textarea name="customInstruction" maxLength={500} placeholder="Uma orientação breve para o paciente." /></label>
          <div className="grid-two">
            <label>Disponível a partir de<input type="datetime-local" name="availableFrom" /></label>
            <label>Disponível até<input type="datetime-local" name="availableUntil" /></label>
          </div>
          <label className="checkbox-label"><input type="checkbox" name="allowReuse" defaultChecked /> Permitir nova execução após concluir</label>
          <div className="row"><Button disabled={busy}>Confirmar indicação</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(false)}>Cancelar</Button></div>
        </form>
      </Resource>
    </Card>
  );
}
