"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Play, Save, MessageSquareText, ClipboardCheck, CalendarDays, CheckCircle2, ListChecks, PencilLine, XCircle } from "lucide-react";
import { remainingDraft } from "@/lib/tool-state";
import { libraryPresentation } from "@/lib/library-presentation";
import { PatientToolChooser } from "./patient-tool-chooser";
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
import { Card, Empty, ErrorText, Header, Message, Resource, useConfirmDialog, useResource } from "./common";

import { ArtifactsList } from "@/features/therapeutic-tools/components/ArtifactsList";

export { PatientTools } from "@/features/patient/tools/screens/PatientTools";

// Memory only: preserves pending edits across SPA back/forward navigation.
const pendingSessionDrafts = new Map<string, Record<string, unknown>>();
const localDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";

function labelForStatus(status: string) {
  return status === "IN_PROGRESS" ? "Em andamento" : status === "COMPLETED" ? "Concluída" : status === "ABANDONED" ? "Encerrada" : status;
}

type ToolPillOption = { id: string | number; label: string };

/** A seleção é visual, mas preserva os valores originais enviados à API. */
function ToolPillOptions({
  options,
  selected,
  onSelect,
  disabled = false,
  multiple = false,
}: {
  options: readonly ToolPillOption[];
  selected: readonly (string | number)[];
  onSelect: (id: string | number) => void;
  disabled?: boolean;
  multiple?: boolean;
}) {
  if (!options.length) return <p className="hint" role="status">Nenhuma opção disponível nesta etapa.</p>;
  return (
    <div className="tool-field-pills" role="group" aria-label={multiple ? "Selecione uma ou mais opções" : "Selecione uma opção"}>
      {options.map((option) => {
        const active = selected.includes(option.id);
        return (
          <button
            key={String(option.id)}
            type="button"
            className={`tool-field-pill${active ? " is-selected" : ""}`}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onSelect(option.id)}
          >
            {active && <CheckCircle2 size={17} strokeWidth={2} aria-hidden="true" />}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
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
  if (field.kind === "number") {
    // Escalas curtas e discretas são escolhas, não um campo de digitação.
    const smallScale = field.integer && Number.isInteger(field.min) && Number.isInteger(field.max) && field.max >= field.min && field.max - field.min <= 10;
    if (smallScale) {
      const options = Array.from({ length: field.max - field.min + 1 }, (_, index) => ({ id: field.min + index, label: String(field.min + index) }));
      return <ToolPillOptions options={options} selected={typeof value === "number" ? [value] : []} disabled={disabled} onSelect={(id) => onChange(value === id ? undefined : Number(id))} />;
    }
    return <input disabled={disabled} type="number" min={field.min} max={field.max} step={field.integer ? 1 : "any"} value={typeof value === "number" ? value : ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />;
  }
  if (field.kind === "boolean")
    return <ToolPillOptions
      options={[{ id: "true", label: "Sim" }, { id: "false", label: "Não" }]}
      selected={typeof value === "boolean" ? [String(value)] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === (id === "true") ? undefined : id === "true")}
    />;
  if (field.kind === "choice")
    return <ToolPillOptions
      options={field.options}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  if (field.kind === "emotion")
    return <ToolPillOptions
      options={(emotions ?? []).map((emotion) => ({ id: emotion.id, label: emotion.name }))}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  if (field.kind === "date_time") {
    const v = typeof value === "string" ? localDateTime(value) : "";
    return <input disabled={disabled} type="datetime-local" value={v} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : undefined)} />;
  }
  if (field.kind === "reference") {
    const options = referenceOptions(context[field.key]);
    return <ToolPillOptions
      options={options}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const options = referenceOptions(context[field.item.key]);
    const current = Array.isArray(value) ? value.map(String) : [];
    return <ToolPillOptions
      options={options}
      selected={current}
      multiple
      disabled={disabled}
      onSelect={(id) => onChange(toggleSelection(current, String(id), field))}
    />;
  }
  if (field.kind === "list" && field.item.kind === "choice") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <ToolPillOptions
      options={field.item.options}
      selected={current}
      multiple
      disabled={disabled}
      onSelect={(id) => {
        const optionId = String(id);
        if (current.includes(optionId)) { onChange(current.filter((item) => item !== optionId)); return; }
        if (field.exclusive?.includes(optionId)) { onChange([optionId]); return; }
        const withoutExclusive = current.filter((item) => !field.exclusive?.includes(item));
        onChange([...withoutExclusive, optionId].slice(0, field.max));
      }}
    />;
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
          <fieldset className="tool-field-nested-group" key={f.key}>
            <legend>
              {(f.key === "partA" || f.key === "partB") ? String(context[f.key] || fieldLabel(f.key)) : fieldLabel(f.key)} {f.required && <span aria-hidden="true">*</span>}
            </legend>
            <FieldEditor
              field={f.field}
              value={current[f.key]}
              emotions={f.key === "secondary" ? emotions?.filter(e => e.id !== current.primary) : emotions}
              context={context}
              disabled={disabled}
              onChange={(next) => { const result = { ...current, [f.key]: next }; if (f.key === "primary" && Array.isArray(result.secondary)) result.secondary = result.secondary.filter(v => v !== next); if (next === undefined || (!f.required && next === "")) delete result[f.key]; onChange(result); }}
            />
          </fieldset>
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

export function ToolSessionView({ id, readOnly = false }: { id: string; readOnly?: boolean }) {
  const session = useResource<ToolSession>(`/tool-sessions/${id}`);
  const emotions = useResource<Emotion[]>("/emotions");
  const historicalEmotions = useResource<Emotion[]>("/emotions/history");
  const [stepIndex, setStepIndex] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const actionRef = useRef(false);
  const draftRef = useRef<Record<string, unknown>>(readOnly ? {} : pendingSessionDrafts.get(id) || {});
  const [draft, updateDraft] = useState<Record<string, unknown>>(draftRef.current);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const feedbackDialogRef = useRef<HTMLElement | null>(null);
  const feedbackFirstOptionRef = useRef<HTMLButtonElement | null>(null);
  const confirmation = useConfirmDialog();
  const router = useRouter();
  useEffect(() => {
    if (!feedbackOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [feedbackOpen]);
  useEffect(() => {
    if (!feedbackOpen || busy || feedbackDialogRef.current?.contains(document.activeElement)) return;
    feedbackFirstOptionRef.current?.focus();
  }, [feedbackOpen, busy]);
  // Global keyboard listener: a dialog region must not carry interactive handlers.
  // Escape dismisses feedback; Tab stays within the modal, including when focus
  // moves outside it. The listener is registered only while the dialog is open.
  useEffect(() => {
    if (!feedbackOpen) return;
    const handleFeedbackKeys = (event: KeyboardEvent) => {
      const dialog = feedbackDialogRef.current;
      if (!dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!busy && !actionRef.current) {
          setFeedbackOpen(false);
          if (!readOnly) router.replace("/app/ferramentas");
        }
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      )).filter((node) => node.getClientRects().length > 0);
      if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", handleFeedbackKeys);
    return () => document.removeEventListener("keydown", handleFeedbackKeys);
  }, [feedbackOpen, busy, readOnly, router]);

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
        if (!readOnly) {
          setFeedback("");
          setFeedbackError("");
          setFeedbackOpen(true);
        }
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
    if (actionRef.current) return;
    actionRef.current = true;
    setBusy(true); setFeedbackError("");
    try {
      const form = new FormData(e.currentTarget);
      await api(`/tool-sessions/${id}/feedback`, "PUT", { rating: feedback, comment: session.data?.definition.category === "SELF_GUIDED" ? null : String(form.get("comment") || "") || null });
      if (readOnly) {
        setFeedbackOpen(false);
        setMessage("Feedback enviado.");
      } else {
        setFeedbackOpen(false);
        router.replace("/app/ferramentas");
      }
    } catch (error) { setFeedbackError(ErrorText(error)); }
    finally { actionRef.current = false; setBusy(false); }
  }
  function dismissFeedback() {
    if (busy || actionRef.current) return;
    setFeedbackOpen(false);
    if (!readOnly) router.replace("/app/ferramentas");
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
            {session.data.phase === "REVIEW" && <Card><h2>Plano salvo</h2><dl className="artifact-fields">{session.data.definition.steps.filter(s => (s.config.phase === "PLAN" || (session.data!.definition.version === "1.0" && s.order < (session.data!.definition.code === "DBT-002" ? 10 : 9))) && values[s.key] !== undefined).map(s => <div key={s.id}><dt>{s.title}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{formatAnswer(s.config.answer, values[s.key], { ...session.data!.configuration, ...values }, historicalEmotions.data || emotions.data || [])}</dd></div>)}</dl></Card>}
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
                    <ToolPreview step={step} session={session.data!} values={values} emotions={historicalEmotions.data || emotions.data || []} />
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
              <div className="tool-feedback-entry">
                <p className="hint">A atividade foi concluída e está salva no seu histórico.</p>
                <Button variant="outline" type="button" disabled={busy} onClick={() => { setFeedback(""); setFeedbackError(""); setFeedbackOpen(true); }}>
                  <MessageSquareText size={17} /> {readOnly ? "Avaliar atividade" : "Enviar feedback"}
                </Button>
              </div>
            )}
          </>
        )}
      </Resource>
      {feedbackOpen && session.data?.status === "COMPLETED" && (
        <div className="dialog-backdrop tool-completion-backdrop" role="presentation">
          <section
            ref={feedbackDialogRef}
            className="tool-completion-dialog"
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="tool-completion-dialog-heading"
            aria-describedby="tool-completion-dialog-description"
          >
            <div className="tool-completion-dialog-header">
              <span className="tool-completion-dialog-icon" aria-hidden="true"><CheckCircle2 size={22} /></span>
              <div>
                <div className="eyebrow">{readOnly ? "AVALIAÇÃO DA ATIVIDADE" : "ATIVIDADE CONCLUÍDA"}</div>
                <h2 id="tool-completion-dialog-heading">{readOnly ? "Avaliação profissional" : "Como foi realizar esta atividade?"}</h2>
              </div>
            </div>
            <p id="tool-completion-dialog-description" className="tool-completion-description">
              {readOnly ? "Registre a utilidade percebida. Isso não constitui uma medida de eficácia clínica." : "Sua atividade já está salva. Se quiser, conte como foi para você."}
            </p>
            <form className="tool-completion-form" onSubmit={sendFeedback}>
              <fieldset className="tool-completion-rating">
                <legend>Escolha uma opção</legend>
                <div className="tool-completion-pills">
                  {(readOnly ? [
                    { id: "USEFUL", label: "Útil" },
                    { id: "PARTIALLY_USEFUL", label: "Parcialmente útil" },
                    { id: "NOT_USEFUL", label: "Não útil" },
                  ] : [
                    { id: "EASY", label: "Fácil de realizar" },
                    { id: "NEUTRAL", label: "Neutra" },
                    { id: "DIFFICULT", label: "Difícil de realizar" },
                  ]).map((option, index) => (
                    <button
                      key={option.id}
                      ref={index === 0 ? feedbackFirstOptionRef : undefined}
                      type="button"
                      className={`tool-completion-pill ${feedback === option.id ? "is-selected" : ""}`}
                      aria-pressed={feedback === option.id}
                      disabled={busy}
                      onClick={() => setFeedback(option.id)}
                    >
                      {feedback === option.id && <CheckCircle2 size={16} aria-hidden="true" />}
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {session.data.definition.category !== "SELF_GUIDED" && (
                <label className="tool-completion-comment">Comentário opcional
                  <textarea name="comment" maxLength={500} disabled={busy} placeholder="Se desejar, escreva algumas palavras sobre a experiência." />
                </label>
              )}
              {feedbackError && <div role="alert" className="tool-completion-error">{feedbackError}</div>}
              <div className="tool-completion-actions">
                <Button type="button" variant="ghost" disabled={busy} onClick={dismissFeedback}>{readOnly ? "Fechar" : "Agora não"}</Button>
                <Button type="submit" disabled={!feedback || busy}>
                  <MessageSquareText size={17} /> {busy ? "Enviando…" : "Enviar feedback"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
      {confirmation.dialog}
    </>
  );
}

function ProfessionalToolIcon({ code }: { code: string }) {
  const Icon = libraryPresentation(code).icon;
  return <span className="professional-tool-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8}/></span>;
}

function assignmentLabel(status: ToolAssignment["status"]) {
  switch (status) {
    case "ACTIVE": return "Ativa";
    case "COMPLETED": return "Concluída";
    case "CANCELLED": return "Cancelada";
    case "EXPIRED": return "Expirada";
  }
}

export function ProfessionalPatientTools({ patientId }: { patientId: string }) {
  const assignments = useResource<ToolAssignment[]>(`/psychologist/patients/${patientId}/tool-assignments?limit=50&offset=0`);
  const sessions = useResource<ToolSessionSummary[]>(`/psychologist/patients/${patientId}/tool-sessions?limit=50&offset=0`);
  const artifacts = useResource<ToolArtifact[]>(`/psychologist/patients/${patientId}/tool-artifacts?limit=50&offset=0`);
  const [assignmentFilter, setAssignmentFilter] = useState<"ALL" | "ACTIVE" | "OTHER">("ALL");
  const [sessionFilter, setSessionFilter] = useState<"ALL" | ToolSessionSummary["status"]>("ALL");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const confirmation = useConfirmDialog();
  const [selectingTool, setSelectingTool] = useState(false);
  const [toolToAssign, setToolToAssign] = useState<ToolCatalogItem | null>(null);
  const visibleAssignments = (assignments.data ?? []).filter((a) =>
    assignmentFilter === "ALL" || (assignmentFilter === "ACTIVE" ? a.status === "ACTIVE" : a.status !== "ACTIVE")
  );
  const visibleSessions = (sessions.data ?? []).filter((s) => sessionFilter === "ALL" || s.status === sessionFilter);

  async function cancel(id: string) {
    if (!(await confirmation.confirm({
      title: "Cancelar indicação?",
      description: "A indicação deixará de ficar ativa para este paciente. As atividades já registradas não serão excluídas.",
      confirmLabel: "Cancelar indicação",
      destructive: true,
    }))) return;
    setBusy(id); setError("");
    try { await api(`/tool-assignments/${id}`, "PATCH", { status: "CANCELLED" }); assignments.reload(); }
    catch (e) { setError(ErrorText(e)); }
    finally { setBusy(null); }
  }

  async function edit(a: ToolAssignment, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const availableFrom = String(form.get("availableFrom") || "");
    const availableUntil = String(form.get("availableUntil") || "");
    if (availableUntil && availableFrom && new Date(availableUntil) < new Date(availableFrom)) {
      setError("A data final deve ser posterior à data inicial da indicação.");
      return;
    }
    setBusy(a.id); setError("");
    try {
      await api(`/tool-assignments/${a.id}`, "PATCH", {
        customInstruction: String(form.get("customInstruction") || "").trim() || null,
        availableFrom: availableFrom ? new Date(availableFrom).toISOString() : a.availableFrom,
        availableUntil: availableUntil ? new Date(availableUntil).toISOString() : null,
        allowReuse: form.get("allowReuse") === "on",
      });
      assignments.reload();
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(null); }
  }

    // A ficha do paciente já determina o destinatário. Não solicitar o nome novamente.
  if (selectingTool) {
    return (
      <div className="professional-tools-view patient-activities-v2">
        {toolToAssign ? (
          <section aria-label="Configurar ferramenta para este paciente">
            <div className="patient-tool-assignment-back">
              <Button variant="ghost" type="button" onClick={() => setToolToAssign(null)}>
                <ArrowRight size={16} aria-hidden="true" style={{ transform: "rotate(180deg)" }}/> Voltar à seleção
              </Button>
            </div>
            <ToolAssignmentForm tool={toolToAssign} fixedPatientId={patientId} onDone={(saved) => {
              if (saved) {
                assignments.reload();
                setSelectingTool(false);
              }
              setToolToAssign(null);
            }} />
          </section>
        ) : (
          <PatientToolChooser onChoose={setToolToAssign} onCancel={() => setSelectingTool(false)}/>
        )}
      </div>
    );
  }

  return (
    <div className="professional-tools-view patient-activities-v2">
      <header className="patient-activities-intro">
        <div>
          <div className="eyebrow">ACOMPANHAMENTO TERAPÊUTICO</div>
          <h2>Atividades do paciente</h2>
          <p>Consulte as indicações, acompanhe as atividades realizadas e acesse os materiais compartilhados.</p>
        </div>
        <Button type="button" onClick={() => { setToolToAssign(null); setSelectingTool(true); }}><ClipboardCheck size={17} aria-hidden="true"/> Indicar ferramenta</Button>
      </header>
      {error && <Message error>{error}</Message>}

      <section className="professional-tool-section" aria-labelledby="professional-assigned-tools-title">
        <div className="professional-tool-section-heading">
          <div className="patient-activities-section-title">
            <span className="patient-activities-heading-icon" aria-hidden="true"><ListChecks size={19}/></span>
            <div>
              <h3 id="professional-assigned-tools-title">Ferramentas indicadas</h3>
              <p>Indicações realizadas para este acompanhamento e suas condições de disponibilidade.</p>
            </div>
          </div>
        </div>
        <div className="patient-activities-filter" role="group" aria-label="Filtrar indicações">
          {([
            ["ALL", "Todas"],
            ["ACTIVE", "Ativas"],
            ["OTHER", "Encerradas"],
          ] as const).map(([id, label]) => (
            <button type="button" key={id} className={assignmentFilter === id ? "is-selected" : ""} aria-pressed={assignmentFilter === id} onClick={() => setAssignmentFilter(id)}>{label}</button>
          ))}
        </div>
        <Resource {...assignments} loadingVariant="list">
          {!assignments.data?.length ? <Empty title="Nenhuma ferramenta indicada">Indique uma atividade pela Biblioteca Terapêutica para iniciar o acompanhamento.</Empty> :
            !visibleAssignments.length ? <p className="patient-activities-empty-filter">Não há indicações nesse filtro.</p> : (
              <div className="professional-assignment-list">
                {visibleAssignments.map((a) => (
                  <article className="professional-assignment-item" key={a.id}>
                    <div className="professional-assignment-main">
                      <ProfessionalToolIcon code={a.toolCode}/>
                      <div className="patient-activities-row-content">
                        <div className="professional-assignment-title">
                          <strong>{a.toolName || "Atividade indicada"}</strong>
                          <span className={`patient-activity-status patient-activity-status--${a.status.toLowerCase()}`}>{assignmentLabel(a.status)}</span>
                        </div>
                        <p className="patient-activities-dates"><CalendarDays size={13} aria-hidden="true"/> Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</p>
                        <p className="patient-activities-reuse">{a.allowReuse ? "Pode ser reutilizada" : "Uso único"}</p>
                        {a.customInstruction && <div className="professional-assignment-guidance"><span>Orientação enviada</span><p>{a.customInstruction}</p></div>}
                      </div>
                    </div>
                    {a.status === "ACTIVE" && (
                      <div className="professional-assignment-actions">
                        <details className="assignment-details">
                          <summary><PencilLine size={15} aria-hidden="true"/> Editar indicação</summary>
                          <form className="stack assignment-edit-form" onSubmit={(e) => void edit(a, e)}>
                            <label>Orientação para o paciente<textarea name="customInstruction" defaultValue={a.customInstruction || ""} maxLength={500} placeholder="Opcional: orientação breve que acompanha a atividade."/></label>
                            <div className="grid-two">
                              <label>Disponível a partir de<input name="availableFrom" type="datetime-local" defaultValue={localDateTime(a.availableFrom)} required /></label>
                              <label>Disponível até<input name="availableUntil" type="datetime-local" defaultValue={localDateTime(a.availableUntil)} /></label>
                            </div>
                            <label className="checkbox-label"><input name="allowReuse" type="checkbox" defaultChecked={a.allowReuse}/> Permitir reutilização</label>
                            <Button type="submit" variant="outline" size="sm" disabled={busy !== null}>{busy === a.id ? "Salvando…" : "Salvar alterações"}</Button>
                          </form>
                        </details>
                        <Button type="button" variant="ghost" size="sm" className="patient-activities-cancel" disabled={busy !== null} onClick={() => void cancel(a.id)}><XCircle size={15} aria-hidden="true"/> Cancelar indicação</Button>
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
          <div className="patient-activities-section-title">
            <span className="patient-activities-heading-icon" aria-hidden="true"><Play size={18}/></span>
            <div>
              <h3 id="professional-tool-sessions-title">Atividades iniciadas</h3>
              <p>Execuções iniciadas pelo paciente, incluindo atividades em andamento, concluídas ou encerradas.</p>
            </div>
          </div>
        </div>
        <div className="patient-activities-filter" role="group" aria-label="Filtrar atividades iniciadas">
          {([
            ["ALL", "Todas"],
            ["IN_PROGRESS", "Em andamento"],
            ["COMPLETED", "Concluídas"],
            ["ABANDONED", "Encerradas"],
          ] as const).map(([id, label]) => (
            <button type="button" key={id} className={sessionFilter === id ? "is-selected" : ""} aria-pressed={sessionFilter === id} onClick={() => setSessionFilter(id)}>{label}</button>
          ))}
        </div>
        <Resource {...sessions} loadingVariant="list">
          {!sessions.data?.length ? <Empty title="Nenhuma atividade iniciada">Quando o paciente iniciar uma atividade, ela aparecerá aqui.</Empty> :
            !visibleSessions.length ? <p className="patient-activities-empty-filter">Não há atividades nesse filtro.</p> : (
              <div className="professional-tool-session-list">
                {visibleSessions.map((session) => (
                  <Link href={`/app/ferramentas/sessoes/${session.id}?professional=1`} className="professional-tool-session-row" key={session.id}>
                    <ProfessionalToolIcon code={session.toolCode}/>
                    <span className="patient-activities-row-content">
                      <strong>{session.toolName || "Atividade"}</strong>
                      <small>Iniciada em {dateTime(session.startedAt)}</small>
                    </span>
                    <span className={`patient-activity-status patient-activity-status--${session.status.toLowerCase()}`}>{labelForStatus(session.status)}</span>
                    <ArrowRight size={18} aria-hidden="true" className="patient-activities-arrow"/>
                  </Link>
                ))}
              </div>
            )}
        </Resource>
      </section>
      <ArtifactsList resource={artifacts}/>
      <p className="patient-activities-privacy-note"><CheckCircle2 size={15} aria-hidden="true"/> Exibimos somente informações das atividades acessíveis no vínculo com este paciente.</p>
      {confirmation.dialog}
    </div>
  );
}
export function ToolAssignmentForm({ tool, onDone, fixedPatientId }: { tool: ToolCatalogItem; onDone: (saved: boolean) => void; fixedPatientId?: string }) {
  const patients = useResource<Patient[]>(fixedPatientId ? null : "/psychologist/patients?limit=100&offset=0");
  const [patientId, setPatientId] = useState(fixedPatientId ?? "");
  const recipientId = fixedPatientId ?? patientId;
  const [configuration, setConfiguration] = useState<Record<string, unknown>>({ ...tool.definition.defaults });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!recipientId) return;
    const pending = tool.definition.assignmentFields.find(f => (f.required || configuration[f.key] !== undefined) && !validValue(f.field, configuration[f.key], configuration));
    if (pending) { setError(`Revise a configuração “${fieldLabel(pending.key)}” antes de indicar.`); return; }
    if (tool.definition.rules.requiresGuidance && configuration.priorGuidanceConfirmed !== true) { setError("Confirme que a orientação prévia foi realizada com o paciente."); return; }
    if (tool.definition.rules.requiresContentReview && configuration.contentReviewConfirmed !== true) { setError("Revise o conteúdo desta adaptação e confirme as condições de uso antes da indicação."); return; }
    const form = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      await api(`/psychologist/patients/${recipientId}/tool-assignments`, "POST", {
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
          {fixedPatientId ? <p className="patient-tool-locked-recipient" role="status">Esta indicação será vinculada automaticamente ao paciente desta ficha.</p> : <label>Paciente<select value={patientId} onChange={(e) => setPatientId(e.target.value)} required><option value="">Selecione</option>{patients.data?.map((p) => <option value={p.id} key={p.id}>{p.displayName}</option>)}</select></label>}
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
