"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { BookOpen, Clock, Play, RotateCcw, Save, Archive, MessageSquareText } from "lucide-react";
import { visibleToolSteps, toolMutationAnswers, remainingDraft } from "@/lib/tool-state";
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
import { Card, Empty, ErrorText, Header, Message, Resource, Status, useResource } from "./common";

const fieldLabels: Record<string, string> = {
  focus: "Foco da atividade",
  allowScheduling: "Permitir planejamento com data",
  reviewBy: "Data sugerida para revisão",
  showMatrix: "Exibir matriz de alternativas",
  timerSeconds: "Tempo sugerido",
  domains: "Áreas da vida",
  priorGuidanceConfirmed: "Orientação prévia confirmada",
  reviewEnabled: "Ativar etapa de revisão",
  title: "Título opcional",
  negotiationEnabled: "Incluir espaço para negociação",
  views: "Visualizações do mapa corporal",
  rounds: "Número de rodadas",
  partA: "Nome da primeira parte",
  partB: "Nome da segunda parte",
  modes: "Modos, partes ou estados",
  modeTerm: "Termo usado na atividade",
  needs: "Necessidades que poderão aparecer",
  creationMode: "Modo de criação",
  initialTexts: "Textos iniciais",
  label: "Nome",
};
const fieldLabel = (key: string) => fieldLabels[key] || key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
const localDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";

function labelForStatus(status: string) {
  return status === "IN_PROGRESS" ? "Em andamento" : status === "COMPLETED" ? "Concluída" : status === "ABANDONED" ? "Encerrada" : status;
}

function FieldEditor({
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
    const options = Array.isArray(source)
      ? source.map((item) => typeof item === "string" ? { id: item, label: item } : item && typeof item === "object" ? { id: String((item as Record<string, unknown>).id || ""), label: String((item as Record<string, unknown>).label || (item as Record<string, unknown>).title || (item as Record<string, unknown>).id || "") } : { id: "", label: "" }).filter((item) => item.id)
      : [];
    return <select disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}><option value="">Selecione</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const source = context[field.item.key];
    const options = Array.isArray(source)
      ? source.map((item) => typeof item === "string" ? { id: item, label: item } : item && typeof item === "object" ? { id: String((item as Record<string, unknown>).id || ""), label: String((item as Record<string, unknown>).label || (item as Record<string, unknown>).title || (item as Record<string, unknown>).id || "") } : { id: "", label: "" }).filter((item) => item.id)
      : [];
    const current = Array.isArray(value) ? value : [];
    return <div className="stack compact-stack">{options.map((o) => <label className="checkbox-label" key={o.id}><input disabled={disabled} type="checkbox" checked={current.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...current, o.id].slice(0, field.max) : current.filter((x) => x !== o.id))} />{o.label}</label>)}</div>;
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
            {fieldLabel(f.key)} {f.required && <span aria-hidden="true">*</span>}
            <FieldEditor
              field={f.field}
              value={current[f.key]}
              emotions={emotions}
              context={context}
              disabled={disabled}
              onChange={(next) => onChange({ ...current, [f.key]: next })}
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
    <>
      <Header eyebrow="FERRAMENTAS" title="Práticas e atividades" description="Use práticas autoguiadas ou retome atividades indicadas pelo profissional." />
      <div className="tabs">
        <Button variant={tab === "tools" ? "default" : "ghost"} onClick={() => setTab("tools")}>Disponíveis</Button>
        <Button variant={tab === "sessions" ? "default" : "ghost"} onClick={() => setTab("sessions")}>Minhas atividades</Button>
        <Button variant={tab === "artifacts" ? "default" : "ghost"} onClick={() => setTab("artifacts")}>Meus cartões</Button>
      </div>
      {error && <Message error>{error}</Message>}
      {tab === "tools" && (
        <div className="stack">
          <Card>
            <h2>Práticas autoguiadas</h2>
            <p className="hint">Exercícios breves de autorregulação que você pode iniciar quando quiser.</p>
            <Resource {...self}>
              {self.data?.length === 0 && <Empty title="Nenhuma prática disponível">As práticas disponíveis para sua conta aparecerão aqui.</Empty>}
              <div className="grid-equal" style={{ marginTop: 18 }}>
                {self.data?.map((tool) => (
                  <article className="entry" key={tool.id}>
                    <BookOpen size={20} />
                    <h3>{tool.definition.name}</h3>
                    <p>{tool.definition.description}</p>
                    <small><Clock size={13} className="inline" /> {tool.definition.estimatedDuration}</small>
                    <Button disabled={busy === tool.toolVersionId} onClick={() => start(tool.toolVersionId)} style={{ marginTop: 12 }}>
                      <Play /> Iniciar
                    </Button>
                  </article>
                ))}
              </div>
            </Resource>
          </Card>
          <Card>
            <h2>Atividades indicadas</h2>
            <p className="hint">Atividades terapêuticas aparecem aqui quando são indicadas pelo profissional com vínculo ativo.</p>
            <Resource {...assignments}>
              {!assignments.data?.length ? (
                <Empty title="Nenhuma atividade indicada">Quando houver uma indicação, ela aparecerá aqui.</Empty>
              ) : (
                assignments.data.map((a) => (
                  <article className="entry" key={a.id}>
                    <div className="row spread"><strong>Atividade indicada</strong><Status value={a.status} /></div>
                    {a.customInstruction && <p>{a.customInstruction}</p>}
                    <small>Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</small>
                    {a.status === "ACTIVE" && <Button disabled={busy === a.toolVersionId} onClick={() => start(a.toolVersionId, a.id)} style={{ marginTop: 12 }}><Play /> Iniciar atividade</Button>}
                  </article>
                ))
              )}
            </Resource>
          </Card>
        </div>
      )}
      {tab === "sessions" && (
        <Card>
          <Resource {...sessions}>
            {!sessions.data?.length ? <Empty title="Nenhuma atividade iniciada">Suas atividades em andamento e concluídas aparecerão aqui.</Empty> : sessions.data.map((s) => (
              <Link className="patient-row" href={`/app/ferramentas/sessoes/${s.id}`} key={s.id}>
                <span className="avatar"><RotateCcw size={17} /></span>
                <div><strong>{labelForStatus(s.status)}</strong><small>Iniciada em {dateTime(s.startedAt)}</small></div>
                <span>→</span>
              </Link>
            ))}
          </Resource>
        </Card>
      )}
      {tab === "artifacts" && <ArtifactsList resource={artifacts} canArchive />}
    </>
  );
}

export function ToolSessionView({ id, readOnly = false }: { id: string; readOnly?: boolean }) {
  const session = useResource<ToolSession>(`/tool-sessions/${id}`);
  const emotions = useResource<Emotion[]>("/emotions");
  const [stepIndex, setStepIndex] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const actionRef = useRef(false);
  const draftRef = useRef<Record<string, unknown>>({});
  const [draft, updateDraft] = useState<Record<string, unknown>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const values = useMemo(() => {
    const base: Record<string, unknown> = {};
    session.data?.answers.forEach((a) => { base[a.key] = a.value; });
    return { ...base, ...draft };
  }, [session.data, draft]);

  function setDraft(update: (old: Record<string, unknown>) => Record<string, unknown>) {
    draftRef.current = update(draftRef.current);
    updateDraft(draftRef.current);
  }
  const visibleSteps = session.data ? visibleToolSteps(session.data, values) : [];
  const currentIndex = Math.min(stepIndex, Math.max(0, visibleSteps.length - 1));
  async function persist(phase?: string) {
    if (!session.data) return null;
    const snapshot = draftRef.current;
    const saved = await api<ToolSession>(`/tool-sessions/${id}`, "PATCH", {
      revision: session.data.revision,
      answers: toolMutationAnswers(session.data, values, phase),
      ...(phase ? { phase } : {}),
    }, { "idempotency-key": crypto.randomUUID() });
    session.replace(saved);
    setDraft(current => remainingDraft(current, snapshot));
    return saved;
  }
  async function save(complete = false) {
    if (!session.data || actionRef.current) return;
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
    if (!session.data || actionRef.current || !window.confirm("Encerrar esta atividade sem concluí-la?")) return;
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
    actionRef.current = true; setBusy(true); setError(""); setMessage("");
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
      <Link href={readOnly ? "/app/pacientes" : "/app/ferramentas"} className="text-link">← Voltar</Link>
      <Resource {...session}>
        {session.data && (
          <>
            <Header eyebrow={session.data.definition.code} title={session.data.definition.name} description={`${session.data.definition.estimatedDuration} · versão ${session.data.definition.version}`} />
            {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).length > 1 && (
              <div className="tabs">
                {session.data.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase)).map((phase) => (
                  <Button key={phase} variant={session.data?.phase === phase ? "default" : "ghost"} disabled={readOnly || busy} onClick={() => changePhase(phase)}>{phase === "MAIN" ? "Atividade" : phase === "PLAN" ? "Plano" : phase === "REVIEW" ? "Revisão" : phase}</Button>
                ))}
              </div>
            )}
            {session.data.customInstruction && <Message><strong>Orientação do profissional:</strong> {session.data.customInstruction}</Message>}
            {session.data.sourceContext?.status === "AVAILABLE" && (
              <Card>
                <h3>Contexto do registro emocional</h3>
                <p>Intensidade registrada: {session.data.sourceContext.intensity}/5</p>
                {session.data.sourceContext.context && <p className="hint">{session.data.sourceContext.context}</p>}
              </Card>
            )}
            {message && <Message>{message}</Message>}
            {error && <Message error>{error}</Message>}
            <p role="status">Etapa {currentIndex + 1} de {visibleSteps.length} · {Object.keys(draft).length ? "Alterações pendentes" : "Progresso confirmado"}</p>
            <progress aria-label="Progresso da atividade" value={currentIndex + 1} max={Math.max(1, visibleSteps.length)} />
            <div className="stack" style={{ marginTop: 18 }}>
              {visibleSteps.slice(currentIndex, currentIndex + 1)
                .map((step) => (
                  <Card key={step.id}>
                    <div className="eyebrow">ETAPA {step.order + 1}</div>
                    <h2>{step.title}</h2>
                    {step.description && <p className="hint" style={{ marginTop: 8 }}>{step.description}</p>}
                    {step.type === "source_context" && <p className="hint">As informações acima vêm do registro emocional autorizado e são somente leitura.</p>}
                    {step.config.timerSeconds?.length ? <p className="hint">Tempo sugerido: {step.config.timerSeconds.join(" / ")} segundos.</p> : null}
                    {step.config.answer && (
                      <div style={{ marginTop: 16 }}>
                        {step.config.repeatBy && Array.isArray(values[step.config.repeatBy]) ? (
                          <div className="stack nested-field">
                            {(values[step.config.repeatBy] as unknown[]).map((marker, index) => {
                              const markerId = typeof marker === "string" ? marker : marker && typeof marker === "object" ? String((marker as Record<string, unknown>).id || index) : String(index);
                              const markerLabel = typeof marker === "string" ? marker : marker && typeof marker === "object" ? String((marker as Record<string, unknown>).label || (marker as Record<string, unknown>).title || `Item ${index + 1}`) : `Item ${index + 1}`;
                              const mapped = values[step.key] && typeof values[step.key] === "object" && !Array.isArray(values[step.key]) ? values[step.key] as Record<string, unknown> : {};
                              return <label key={markerId}>{markerLabel}<FieldEditor field={step.config.answer!} value={mapped[markerId]} emotions={emotions.data || undefined} context={values} disabled={readOnly || finalizing || session.data?.status !== "IN_PROGRESS"} onChange={(value) => setDraft((old) => ({ ...old, [step.key]: { ...mapped, [markerId]: value } }))} /></label>;
                            })}
                          </div>
                        ) : (
                          <FieldEditor
                            field={step.config.answer}
                            value={values[step.key]}
                            emotions={emotions.data || undefined}
                            context={{ ...session.data!.configuration, ...(session.data!.artifactContent || {}), ...values }}
                            disabled={readOnly || finalizing || session.data?.status !== "IN_PROGRESS"}
                            onChange={(value) => setDraft((old) => ({ ...old, [step.key]: value }))}
                          />
                        )}
                      </div>
                    )}
                  </Card>
                ))}
            </div>
            <div className="row"><Button variant="outline" disabled={currentIndex === 0} onClick={() => setStepIndex(currentIndex - 1)}>Voltar</Button><Button disabled={currentIndex >= visibleSteps.length - 1} onClick={() => setStepIndex(currentIndex + 1)}>Continuar</Button></div>
            {!readOnly && session.data.status === "IN_PROGRESS" && (
              <div className="row" style={{ marginTop: 22 }}>
                <Button variant="outline" disabled={busy} onClick={() => save(false)}><Save /> Salvar progresso</Button>
                <Button disabled={busy} onClick={() => save(true)}>Concluir atividade</Button>
                <Button variant="ghost" disabled={busy} onClick={abandon}>Encerrar sem concluir</Button>
              </div>
            )}
            {session.data.status === "COMPLETED" && (
              <div style={{ marginTop: 22 }}><Card>
                <h2>{readOnly ? "Avaliação profissional da atividade" : "Como foi realizar esta atividade?"}</h2>
                {readOnly && <p className="hint">Este feedback descreve a utilidade percebida da atividade e não representa medida de eficácia clínica.</p>}
                <form className="stack" onSubmit={sendFeedback} style={{ marginTop: 14 }}>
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
    </>
  );
}

export function ProfessionalPatientTools({ patientId }: { patientId: string }) {
  const assignments = useResource<ToolAssignment[]>(`/psychologist/patients/${patientId}/tool-assignments?limit=50&offset=0`);
  const sessions = useResource<ToolSessionSummary[]>(`/psychologist/patients/${patientId}/tool-sessions?limit=50&offset=0`);
  const artifacts = useResource<ToolArtifact[]>(`/psychologist/patients/${patientId}/tool-artifacts?limit=50&offset=0`);
  const [error, setError] = useState("");
  async function cancel(id: string) {
    if (!window.confirm("Cancelar esta indicação?")) return;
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
    <div className="stack">
      {error && <Message error>{error}</Message>}
      <Card>
        <div className="row spread"><div><h2>Ferramentas indicadas</h2><p className="hint">A indicação exige vínculo ativo e entitlement.</p></div><Button asChild variant="outline"><Link href="/app/biblioteca">Indicar ferramenta</Link></Button></div>
        <Resource {...assignments}>
          {!assignments.data?.length ? <Empty title="Nenhuma indicação ativa">Use a Biblioteca Terapêutica para indicar uma atividade.</Empty> : assignments.data.map((a) => (
            <article className="entry" key={a.id}>
              <div className="row spread"><strong>Indicação</strong><Status value={a.status} /></div>
              {a.customInstruction && <p>{a.customInstruction}</p>}
              <small>{dateTime(a.availableFrom)}{a.availableUntil ? ` → ${dateTime(a.availableUntil)}` : ""} · reutilização {a.allowReuse ? "permitida" : "única"}</small>
              {a.status === "ACTIVE" && <>
                <details style={{ marginTop: 10 }}>
                  <summary className="text-link">Editar indicação</summary>
                  <form className="stack" onSubmit={(e) => edit(a, e)} style={{ marginTop: 12 }}>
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
              </>}
            </article>
          ))}
        </Resource>
      </Card>
      <Card>
        <h2>Sessões das ferramentas</h2>
        <Resource {...sessions}>
          {!sessions.data?.length ? <Empty title="Nenhuma atividade iniciada">Quando o paciente iniciar uma atividade indicada, ela aparecerá aqui.</Empty> : sessions.data.map((s) => (
            <Link href={`/app/ferramentas/sessoes/${s.id}?professional=1`} className="patient-row" key={s.id}>
              <span className="avatar"><Play size={16} /></span><div><strong>{labelForStatus(s.status)}</strong><small>{dateTime(s.startedAt)}</small></div><span>→</span>
            </Link>
          ))}
        </Resource>
      </Card>
      <ArtifactsList resource={artifacts} />
    </div>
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
    <Card>
      <h2>Cartões e materiais salvos</h2>
      {error && <Message error>{error}</Message>}
      <Resource {...resource}>
        {!resource.data?.length ? <Empty title="Nenhum cartão salvo">Algumas ferramentas podem gerar materiais para consulta posterior.</Empty> : resource.data.map((a) => (
          <article className="entry" key={a.id}>
            <div className="row spread"><strong>{a.session.definition.name}</strong><Status value={a.status} /></div>
            {a.session.artifactContent && <pre className="artifact-preview">{JSON.stringify(a.session.artifactContent, null, 2)}</pre>}
            {canArchive && a.status === "ACTIVE" && <div className="row">
              <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a)}><Play /> Usar cartão</Button>
              <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a, true)}>Criar nova versão</Button>
              <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => archive(a.id)}><Archive /> Arquivar</Button>
            </div>}
          </article>
        ))}
      </Resource>
    </Card>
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
      <p className="hint">A atividade ficará disponível apenas ao paciente selecionado e dentro do vínculo autorizado.</p>
      {error && <Message error>{error}</Message>}
      <Resource {...patients}>
        <form className="stack" onSubmit={submit} style={{ marginTop: 16 }}>
          <label>Paciente<select value={patientId} onChange={(e) => setPatientId(e.target.value)} required><option value="">Selecione</option>{patients.data?.map((p) => <option value={p.id} key={p.id}>{p.displayName}</option>)}</select></label>
          {tool.definition.assignmentFields.map((f) => (
            <label key={f.key}>{fieldLabel(f.key)}{f.required ? " *" : ""}<FieldEditor field={f.field} value={configuration[f.key]} context={configuration} onChange={(value) => setConfiguration((old) => ({ ...old, [f.key]: value }))} /></label>
          ))}
          <label>Orientação opcional<textarea name="customInstruction" maxLength={500} placeholder="Uma orientação breve para o paciente." /></label>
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
