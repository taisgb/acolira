"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ToolSessionView.module.css";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Save, MessageSquareText, CheckCircle2 } from "lucide-react";
import { remainingDraft } from "@/features/therapeutic-tools/model/tool-state";
import { initialValues, visibleSteps as runtimeSteps, mutation, stepValid, reconcile, markerLabel, configuredTitle, patientDescription, timerSettings, formatAnswer, canReview } from "@/features/therapeutic-tools/model/tool-runtime";
import { ToolTimer, BodyMap, ToolPreview } from "@/features/therapeutic-tools/components/ToolComponents";
import { api } from "@/lib/api";
import type { Emotion, ToolSession } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { FieldEditor } from "@/features/therapeutic-tools/components/FieldEditor";
import { createPendingDraftScope } from "@/features/patient/tools/pendingDrafts";


export function ToolSessionView({ id, readOnly = false }: { id: string; readOnly?: boolean }) {
  const session = useResource<ToolSession>(`/tool-sessions/${id}`);
  const emotions = useResource<Emotion[]>("/emotions");
  const historicalEmotions = useResource<Emotion[]>("/emotions/history");
  const [stepIndex, setStepIndex] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const actionRef = useRef(false);
  const [pendingSessionDrafts] = useState(createPendingDraftScope);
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
      <Button variant="ghost" disabled={busy} onClick={leave}><ArrowRight className={withStyles(viewStyles, "back-icon")} size={14} /> Voltar</Button>
      <Resource {...session}>
        {session.data && (
          <>
            <Header
              eyebrow={readOnly ? "ATIVIDADE DO PACIENTE" : "ATIVIDADE"}
              title={session.data.definition.name}
              description={readOnly ? `${session.data.definition.estimatedDuration} · visualização do acompanhamento` : session.data.definition.estimatedDuration}
            />
            {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).length > 1 && (
              <div className={withStyles(viewStyles, "tabs")}>
                {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).map((phase) => (
                  <Button key={phase} variant={session.data?.phase === phase ? "default" : "ghost"} disabled={readOnly || busy || session.data?.status !== "IN_PROGRESS" || (phase === "REVIEW" && !canReview(session.data.definition, values, session.data.configuration))} onClick={() => changePhase(phase)}>{phase === "MAIN" ? "Atividade" : phase === "PLAN" ? (session.data?.phase === "REVIEW" ? "Ajustar plano" : "Plano") : phase === "REVIEW" ? "Registrar tentativa" : phase}</Button>
                ))}
              </div>
            )}
            {session.data.definition.version === "1.0" && <Message>Esta sessão usa a versão anterior da ferramenta. As respostas e escalas originais foram preservadas.</Message>}
            {session.data.phase === "REVIEW" && <Card><h2>Plano salvo</h2><dl className={withStyles(viewStyles, "artifact-fields")}>{session.data.definition.steps.filter(s => (s.config.phase === "PLAN" || (session.data!.definition.version === "1.0" && s.order < (session.data!.definition.code === "DBT-002" ? 10 : 9))) && values[s.key] !== undefined).map(s => <div key={s.id}><dt>{s.title}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{formatAnswer(s.config.answer, values[s.key], { ...session.data!.configuration, ...values }, historicalEmotions.data || emotions.data || [])}</dd></div>)}</dl></Card>}
            {session.data.sourceContext?.status === "UNAVAILABLE" && <Message>O registro de origem está indisponível. Na versão 1.1, preencha o contexto e a intensidade inicial desta prática separadamente.</Message>}
            {session.data.definition.code === "GES-003" && <Message>Você pode interromper a reflexão sem produzir uma síntese. Observe o ambiente e retome o apoio combinado no acompanhamento.</Message>}
            {session.data.customInstruction && <Message><strong>Orientação do profissional:</strong> {session.data.customInstruction}</Message>}
            {session.data.sourceContext?.status === "AVAILABLE" && (
              <section className={withStyles(viewStyles, "tool-source-context")} aria-label="Contexto do registro emocional">
                <div>
                  <div className={withStyles(viewStyles, "eyebrow")}>CONTEXTO DO REGISTRO</div>
                  <h3>Registro emocional relacionado</h3>
                </div>
                <div className={withStyles(viewStyles, "tool-source-context-value")}>
                  <span>Intensidade</span>
                  <strong>{session.data.sourceContext.intensity}/5</strong>
                </div>
                {session.data.sourceContext.context && <p>{session.data.sourceContext.context}</p>}
              </section>
            )}
            {message && <Message>{message}</Message>}
            {error && <Message error>{error}</Message>}
            <div className={withStyles(viewStyles, "tool-progress-block")} role="status" aria-live="polite">
              <div className={withStyles(viewStyles, "tool-progress-copy")}>
                <span>Etapa {currentIndex + 1} de {Math.max(1, visibleSteps.length)}</span>
                <small>{Object.keys(draft).length ? "Alterações ainda não salvas" : "Progresso salvo"}</small>
              </div>
              <progress className={withStyles(viewStyles, "tool-session-progress")} aria-label="Progresso da atividade" value={currentIndex + 1} max={Math.max(1, visibleSteps.length)} />
            </div>
            <div className={withStyles(viewStyles, "stack tool-session-step")}>
              {visibleSteps.slice(currentIndex, currentIndex + 1)
                .map((step) => (
                  <Card key={step.id} className={withStyles(viewStyles, "tool-focus-card tool-session-focus-card")}>
                    <div className={withStyles(viewStyles, "eyebrow")}>ETAPA {currentIndex + 1}</div>
                    <h2>{configuredTitle(session.data!.definition, step, session.data!.configuration)}</h2>
                    {patientDescription(step) && <p className={withStyles(viewStyles, "hint tool-step-description")}>{patientDescription(step)}</p>}
                    {step.type === "source_context" && <p className={withStyles(viewStyles, "hint")}>As informações acima vêm do registro emocional autorizado e são somente leitura.</p>}
                    {timerSettings(step, values, session.data!.configuration).seconds.length > 0 && <ToolTimer key={`${step.id}:${timerSettings(step, values, session.data!.configuration).seconds.join(",")}`} {...timerSettings(step, values, session.data!.configuration)} disabled={readOnly || busy || session.data?.status !== "IN_PROGRESS"} />}
                    <ToolPreview step={step} session={session.data!} values={values} emotions={historicalEmotions.data || emotions.data || []} />
                    {step.config.answer && (
                      <div className={withStyles(viewStyles, "tool-step-field")}>
                        {step.config.repeatBy && Array.isArray(values[step.config.repeatBy]) ? (
                          <div className={withStyles(viewStyles, "stack nested-field")}>
                            {(values[step.config.repeatBy] as unknown[]).map((marker, index) => {
                              const markerId = typeof marker === "string" ? marker : marker && typeof marker === "object" ? String((marker as Record<string, unknown>).id || index) : String(index);
                              const caption = typeof marker === "string" ? marker : marker && typeof marker === "object" ? markerLabel(marker, index) : `Item ${index + 1}`;
                              const mapped = values[step.key] && typeof values[step.key] === "object" && !Array.isArray(values[step.key]) ? values[step.key] as Record<string, unknown> : {};
                              return <fieldset key={markerId}><legend>{caption}</legend><FieldEditor ariaLabel={caption} field={step.config.answer!} value={mapped[markerId]} emotions={emotions.data || undefined} context={values} disabled={readOnly || finalizing || session.data?.status !== "IN_PROGRESS"} onChange={(value) => { const next = { ...mapped, [markerId]: value }; if (value === undefined || (!step.required && value === "")) delete next[markerId]; setDraft(old => ({ ...old, [step.key]: next })); }} /></fieldset>;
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
            <div className={withStyles(viewStyles, "row tool-step-navigation")}>
              <Button variant="outline" disabled={currentIndex === 0} onClick={() => setStepIndex(currentIndex - 1)}>Anterior</Button>
              <Button disabled={currentIndex >= visibleSteps.length - 1} onClick={() => { if (readOnly || session.data?.status !== "IN_PROGRESS" || validatePending(visibleSteps.slice(currentIndex, currentIndex + 1))) setStepIndex(currentIndex + 1); }}>Próxima etapa</Button>
            </div>
            {!readOnly && session.data.status === "IN_PROGRESS" && (
              <div className={withStyles(viewStyles, "row tool-session-actions")}>
                <Button variant="outline" disabled={busy} onClick={() => save(false)}><Save /> Salvar progresso</Button>
                {currentIndex === visibleSteps.length - 1 && (session.data.phase !== "PLAN" || session.data.definition.code === "DBT-002" && (values["05"] !== "nao" || values["05F"] !== "nao-ou-desproporcional" || values["06"] !== "provavelmente-nao" || session.data.configuration.reviewEnabled !== true)) && <Button disabled={busy} onClick={() => save(true)}>Concluir atividade</Button>}
                {session.data.phase === "PLAN" && <><Button variant="outline" disabled={busy} onClick={leave}>Salvar plano e sair</Button>{(session.data.definition.code !== "DBT-002" || session.data.configuration.reviewEnabled === true && values["05"] === "nao" && (session.data.definition.version === "1.0" || values["05F"] === "nao-ou-desproporcional") && values["06"] === "provavelmente-nao") && <Button disabled={busy} onClick={() => changePhase("REVIEW")}>Registrar tentativa</Button>}</>}
                <Button variant="ghost" disabled={busy} onClick={abandon}>Encerrar sem concluir</Button>
              </div>
            )}
            {session.data.status === "COMPLETED" && (
              <div className={withStyles(viewStyles, "tool-feedback-entry")}>
                <p className={withStyles(viewStyles, "hint")}>A atividade foi concluída e está salva no seu histórico.</p>
                <Button variant="outline" type="button" disabled={busy} onClick={() => { setFeedback(""); setFeedbackError(""); setFeedbackOpen(true); }}>
                  <MessageSquareText size={17} /> {readOnly ? "Avaliar atividade" : "Enviar feedback"}
                </Button>
              </div>
            )}
          </>
        )}
      </Resource>
      {feedbackOpen && session.data?.status === "COMPLETED" && (
        <div className={withStyles(viewStyles, "dialog-backdrop tool-completion-backdrop")} role="presentation">
          <section
            ref={feedbackDialogRef}
            className={withStyles(viewStyles, "tool-completion-dialog")}
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="tool-completion-dialog-heading"
            aria-describedby="tool-completion-dialog-description"
          >
            <div className={withStyles(viewStyles, "tool-completion-dialog-header")}>
              <span className={withStyles(viewStyles, "tool-completion-dialog-icon")} aria-hidden="true"><CheckCircle2 size={22} /></span>
              <div>
                <div className={withStyles(viewStyles, "eyebrow")}>{readOnly ? "AVALIAÇÃO DA ATIVIDADE" : "ATIVIDADE CONCLUÍDA"}</div>
                <h2 id="tool-completion-dialog-heading">{readOnly ? "Avaliação profissional" : "Como foi realizar esta atividade?"}</h2>
              </div>
            </div>
            <p id="tool-completion-dialog-description" className={withStyles(viewStyles, "tool-completion-description")}>
              {readOnly ? "Registre a utilidade percebida. Isso não constitui uma medida de eficácia clínica." : "Sua atividade já está salva. Se quiser, conte como foi para você."}
            </p>
            <form className={withStyles(viewStyles, "tool-completion-form")} onSubmit={sendFeedback}>
              <fieldset className={withStyles(viewStyles, "tool-completion-rating")}>
                <legend>Escolha uma opção</legend>
                <div className={withStyles(viewStyles, "tool-completion-pills")}>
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
                      className={withStyles(viewStyles, `tool-completion-pill ${feedback === option.id ? "is-selected" : ""}`)}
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
                <label className={withStyles(viewStyles, "tool-completion-comment")}>Comentário opcional
                  <textarea name="comment" maxLength={500} disabled={busy} placeholder="Se desejar, escreva algumas palavras sobre a experiência." />
                </label>
              )}
              {feedbackError && <div role="alert" className={withStyles(viewStyles, "tool-completion-error")}>{feedbackError}</div>}
              <div className={withStyles(viewStyles, "tool-completion-actions")}>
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
