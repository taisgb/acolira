"use client";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Clock, Play, RotateCcw, Save, Archive, MessageSquareText, ClipboardCheck, Layers3, CalendarDays, CheckCircle2, ListChecks, PencilLine, XCircle, Sprout, MoreHorizontal } from "lucide-react";
import { remainingDraft } from "@/lib/tool-state";
import { libraryPresentation } from "@/lib/library-presentation";
import { PatientToolChooser } from "./patient-tool-chooser";
import { groupByTool, partitionToolSessions, type PatientToolHistorySession } from "@/lib/patient-tool-history";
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

function SessionHistory({ sessions, label }: { sessions: PatientToolHistorySession[]; label: string }) {
  if (!sessions.length) return null;
  return (
    <details className="patient-tools-session-history">
      <summary>{label} ({sessions.length})</summary>
      <ul className="patient-tools-session-history-list">
        {sessions.map((session) => (
          <li key={session.id}>
            <Link href={`/app/ferramentas/sessoes/${session.id}`}>
              <span>{dateTime(session.completedAt ?? session.startedAt)}{session.assignmentId ? " · Indicada" : " · Autoguiada"}</span>
              <span>{session.hasSavedContent ? "Consultar respostas" : "Ver execução"} <ArrowRight size={14} aria-hidden="true" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Ilustrações não clínicas, com fallback para as demais ferramentas do catálogo. */
function toolIllustration(label: string): string | null {
  const text = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (text.includes("pausa consciente")) return "/tool-illustrations/pausa_consciente.png";
  if (text.includes("escaneamento corporal")) return "/tool-illustrations/escaneamento_corporal.png";
  if (text.includes("pensamento automatico")) return "/tool-illustrations/registro_pensamento.png";
  if (text.includes("planejamento de acao")) return "/tool-illustrations/planejamento_acao.png";
  if (text.includes("ritual de relaxamento")) return "/tool-illustrations/ritual_relaxamento.png";
  if (text.includes("atencao plena")) return "/tool-illustrations/atencao_plena.png";
  if (text.includes("grounding") && (text.includes("5-4-3-2-1") || text.includes("54321"))) return "/tool-illustrations/grounding_54321.png";
  if (text.includes("respiracao guiada")) return "/tool-illustrations/respiracao_guiada.png";
  return null;
}

export function PatientTools() {
  const self = useResource<ToolCatalogItem[]>("/tools/self-guided");
  const assignments = useResource<ToolAssignment[]>("/me/tool-assignments?limit=50&offset=0");
  const sessions = useResource<PatientToolHistorySession[]>("/me/tool-sessions?limit=50&offset=0");
  const artifacts = useResource<ToolArtifact[]>("/me/tool-artifacts?limit=50&offset=0");
  const [tab, setTab] = useState<"self" | "assigned" | "completed">("self");
  const [toolSearch, setToolSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const router = useRouter();

  const { selfProgress, indicatedProgress, completed, abandoned } = partitionToolSessions(sessions.data ?? []);
  const activeAssignments = (assignments.data ?? []).filter((item) => item.status === "ACTIVE");
  const searchTerm = toolSearch.trim().toLocaleLowerCase("pt-BR");
  const matchingSelf = (self.data ?? []).filter((tool) => `${tool.definition.name} ${tool.definition.description}`.toLocaleLowerCase("pt-BR").includes(searchTerm));
  const matchingAssignments = activeAssignments.filter((item) => `${item.toolName} ${item.customInstruction ?? ""}`.toLocaleLowerCase("pt-BR").includes(searchTerm));
  const previousAssignments = (assignments.data ?? []).filter((item) => item.status !== "ACTIVE");
  const selfProgressGroups = groupByTool(selfProgress);
  const abandonedSelfGroups = groupByTool(abandoned.filter((item) => item.assignmentId === null));
  const completedGroups = groupByTool(completed);
  const limitedHistory = (sessions.data?.length ?? 0) >= 50;
  // A indicação é identificada pelo ID persistido da atribuição, não apenas pelo nome da ferramenta.
  const indicatedByAssignment = new Map<string, PatientToolHistorySession[]>();
  for (const item of indicatedProgress) {
    if (!item.assignmentId) continue;
    const current = indicatedByAssignment.get(item.assignmentId) ?? [];
    current.push(item);
    indicatedByAssignment.set(item.assignmentId, current);
  }
  const abandonedIndicatedByAssignment = new Map<string, PatientToolHistorySession[]>();
  for (const item of abandoned) {
    if (!item.assignmentId) continue;
    const current = abandonedIndicatedByAssignment.get(item.assignmentId) ?? [];
    current.push(item);
    abandonedIndicatedByAssignment.set(item.assignmentId, current);
  }
  // O contador exibe apenas execuções concluídas presentes no histórico carregado.
  const completedAssignmentCounts = new Map<string, number>();
  for (const item of completed) {
    if (!item.assignmentId) continue;
    completedAssignmentCounts.set(item.assignmentId, (completedAssignmentCounts.get(item.assignmentId) ?? 0) + 1);
  }
  const completedSelfCounts = new Map<string, number>();
  for (const item of completed) {
    if (item.assignmentId !== null) continue;
    const key = item.toolCode || item.toolVersionId;
    completedSelfCounts.set(key, (completedSelfCounts.get(key) ?? 0) + 1);
  }
  const orphanedIndicatedProgress = indicatedProgress.filter((item) =>
    !assignments.data?.some((assignment) => assignment.id === item.assignmentId)
  );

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

  const sections = [
    { id: "self", label: "Práticas autoguiadas", icon: Sprout, count: self.loading || self.error ? null : self.data?.length ?? 0 },
    { id: "assigned", label: "Atividade indicada", icon: ClipboardCheck, count: assignments.loading || assignments.error ? null : activeAssignments.length },
    { id: "completed", label: "Concluídas", icon: CheckCircle2, count: sessions.loading || sessions.error ? null : completedGroups.length },
  ] as const;

  return (
    <div className="patient-tools-page patient-tools-redesign">
      <Header
        eyebrow="FERRAMENTAS"
        title="Práticas e atividades"
        description="Escolha uma prática para este momento ou acompanhe o que já foi indicado para você."
      />

      <div
        className="tabs patient-tool-tabs patient-tools-redesign-tabs"
        role="tablist"
        aria-label="Seções das práticas e atividades"
        tabIndex={0}
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
          const index = buttons.findIndex((item) => item === document.activeElement);
          if (index < 0 || !buttons.length) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
            : event.key === "ArrowRight" ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
          buttons[next]?.focus();
          buttons[next]?.click();
        }}
      >
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <button
              key={section.id}
              type="button"
              id={`patient-tools-tab-${section.id}`}
              role="tab"
              aria-controls={`patient-tools-panel-${section.id}`}
              aria-selected={tab === section.id}
              tabIndex={tab === section.id ? 0 : -1}
              className={tab === section.id ? "tab-active" : ""}
              onClick={() => setTab(section.id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{section.label}</span>
              {section.count !== null && <span className="patient-tools-tab-count" aria-label={`${section.count} itens carregados`}>{section.count >= 50 ? "50+" : section.count}</span>}
            </button>
          );
        })}
      </div>

      {(tab === "self" || tab === "assigned") && (
        <div className="patient-tools-search-area">
          <label htmlFor="patient-tool-search" className="patient-tools-search-label">Buscar atividades</label>
          <input id="patient-tool-search" type="search" value={toolSearch} maxLength={100}
            placeholder="Buscar ferramentas ou objetivos" onChange={(event) => setToolSearch(event.target.value)} />
        </div>
      )}

      {error && <Message error>{error}</Message>}

      {tab === "self" && (
        <div id="patient-tools-panel-self" role="tabpanel" aria-labelledby="patient-tools-tab-self" className="patient-tools-tab-panel">
          <section className="patient-tool-section" aria-labelledby="self-guided-tools-title">
            <div className="patient-tool-section-heading">
              <div>
                <div className="eyebrow">PRÁTICAS AUTOGUIADAS</div>
                <h2 id="self-guided-tools-title">Práticas para o seu momento</h2>
              </div>
              <p>Exercícios que você pode iniciar por conta própria, no seu ritmo.</p>
            </div>
            <Resource {...self} loadingVariant="list">
              {!matchingSelf.length ? (
                <Empty title="Nenhuma prática disponível">As práticas disponíveis para sua conta aparecerão aqui.</Empty>
              ) : (
                <div className="tool-catalog-grid patient-tools-catalog-grid">
                  {matchingSelf.map((tool) => {
                    const Icon = libraryPresentation(tool.definition.code).icon;
                    const progressGroup = selfProgressGroups.find((group) => group.key === tool.definition.code);
                    const progress = progressGroup?.items[0];
                    const ended = abandonedSelfGroups.find((group) => group.key === tool.definition.code);
                    const completionCount = completedSelfCounts.get(tool.definition.code) ?? 0;
                    return (
                      <article className="tool-catalog-item patient-tools-practice" key={tool.id}>
                        {toolIllustration(tool.definition.name) ? (
                          <Image className="patient-tool-illustration" src={toolIllustration(tool.definition.name)!} alt="" width={120} height={120} />
                        ) : <span className="tool-catalog-icon patient-tools-practice-icon" aria-hidden="true"><Icon size={28} /></span>}
                        <div className="tool-catalog-copy">
                          <h3>{tool.definition.name}</h3>
                          <p title={tool.definition.description}>{tool.definition.description}</p>
                          {completionCount > 0 && (
                            <small className="patient-tools-practice-done" title="Contagem de conclusões no histórico carregado (até 50 execuções recentes)">
                              <CheckCircle2 size={13} aria-hidden="true" />
                              Realizada {completionCount} {completionCount === 1 ? "vez" : "vezes"}
                            </small>
                          )}
                        </div>
                        <div className="patient-tools-practice-footer">
                          <span className="patient-tools-duration"><Clock size={14} aria-hidden="true" /> {tool.definition.estimatedDuration}</span>
                          <div className="patient-tools-practice-actions">
                            {progress ? (
                              <>
                                <Button variant="outline" className="patient-tools-secondary-pill" disabled={busy === tool.toolVersionId} onClick={() => void start(tool.toolVersionId)}>
                                  Nova prática
                                </Button>
                                <Link className="patient-tools-primary-pill" href={`/app/ferramentas/sessoes/${progress.id}`}>
                                  <Play size={16} aria-hidden="true" /> Retomar
                                </Link>
                              </>
                            ) : (
                              <Button className="patient-tools-primary-pill" disabled={busy === tool.toolVersionId} onClick={() => void start(tool.toolVersionId)}>
                                <Play size={16} aria-hidden="true" /> Iniciar
                              </Button>
                            )}
                          </div>
                        </div>
                        {(progressGroup && progressGroup.items.length > 1 || ended) && (
                          <details className="patient-tools-card-history">
                            <summary title="Outras execuções" aria-label={`Outras execuções de ${tool.definition.name}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                            <div className="patient-tools-card-history-panel">
                              {progressGroup && progressGroup.items.length > 1 && (
                                <SessionHistory sessions={progressGroup.items.slice(1)} label="Outras sessões iniciadas" />
                              )}
                              {ended && <SessionHistory sessions={ended.items} label="Sessões encerradas sem conclusão" />}
                            </div>
                          </details>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </Resource>
          </section>
        </div>
      )}

      {tab === "assigned" && (
        <div id="patient-tools-panel-assigned" role="tabpanel" aria-labelledby="patient-tools-tab-assigned" className="patient-tools-tab-panel">
          <section className="patient-tool-section" aria-labelledby="assigned-tools-title">
            <div className="patient-tool-section-heading">
              <div><div className="eyebrow">INDICADAS PARA VOCÊ</div><h2 id="assigned-tools-title">Atividades indicadas</h2></div>
              <p>Indicações recebidas e sessões em andamento, sem misturar as práticas autoguiadas.</p>
            </div>
            <Resource {...assignments} loadingVariant="list">
              {!matchingAssignments.length ? (
                <Empty title="Nenhuma indicação ativa">Novas indicações aparecerão aqui. As anteriores continuam disponíveis no histórico abaixo.</Empty>
              ) : (
                <div className="assigned-tools-list patient-tools-assignments">
                  {matchingAssignments.map((a) => {
                    const Icon = libraryPresentation(a.toolCode).icon;
                    const ongoing = indicatedByAssignment.get(a.id) ?? [];
                    const ended = abandonedIndicatedByAssignment.get(a.id) ?? [];
                    const latestOngoing = ongoing[0];
                    return (
                      <article className="assigned-tool-item patient-tools-indicated-card" key={a.id}>
                        {toolIllustration(a.toolName) ? (
                          <Image className="patient-tool-illustration" src={toolIllustration(a.toolName)!} alt="" width={120} height={120} />
                        ) : <span className="tool-catalog-icon assigned-tool-icon" aria-hidden="true"><Icon size={28} /></span>}
                        <div className="assigned-tool-copy">
                          <div className="assigned-tool-heading"><strong>{a.toolName || "Atividade indicada"}</strong><Status value={a.status} /></div>
                          {a.customInstruction && <p className="assigned-tool-guidance">{a.customInstruction}</p>}
                          <small>Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</small>
                          {(completedAssignmentCounts.get(a.id) ?? 0) > 0 && (
                            <small className="patient-tools-practice-done" title="Contagem de conclusões no histórico carregado (até 50 execuções recentes)">
                              <CheckCircle2 size={13} aria-hidden="true" /> Realizada {completedAssignmentCounts.get(a.id)} {completedAssignmentCounts.get(a.id) === 1 ? "vez" : "vezes"}
                            </small>
                          )}
                          {ongoing.length > 0 && <small className="patient-tools-practice-done">{ongoing.length} {ongoing.length === 1 ? "execução" : "execuções"} em andamento</small>}
                        </div>
                        <div className="patient-tools-assignment-actions">
                          {latestOngoing ? (
                            <Link className="patient-tools-primary-pill" href={`/app/ferramentas/sessoes/${latestOngoing.id}`}>
                              <Play size={16} aria-hidden="true" /> Retomar
                            </Link>
                          ) : (
                            <Button disabled={busy === a.toolVersionId} onClick={() => void start(a.toolVersionId, a.id)} className="patient-tools-primary-pill tool-start-action">
                              <Play size={16} aria-hidden="true" /> Iniciar
                            </Button>
                          )}
                        </div>
                        {(ongoing.length > 1 || ended.length > 0) && (
                          <details className="patient-tools-card-history">
                            <summary title="Outras execuções" aria-label={`Outras execuções de ${a.toolName || "atividade indicada"}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                            <div className="patient-tools-card-history-panel">
                              {ongoing.length > 1 && <SessionHistory sessions={ongoing.slice(1)} label="Outras execuções em andamento" />}
                              {ended.length > 0 && <SessionHistory sessions={ended} label="Sessões encerradas sem conclusão" />}
                            </div>
                          </details>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </Resource>
            {!assignments.loading && !assignments.error && previousAssignments.length > 0 && (
              <details className="patient-tools-archived-section">
                <summary>Indicações anteriores ({previousAssignments.length})</summary>
                <div className="assigned-tools-list patient-tools-assignments">
                  {previousAssignments.map((item) => (
                    <article className="assigned-tool-item" key={item.id}>
                      <div className="assigned-tool-main">
                        <span className="tool-catalog-icon assigned-tool-icon" aria-hidden="true"><Archive size={19} /></span>
                        <div className="assigned-tool-copy">
                          <div className="assigned-tool-heading"><strong>{item.toolName || "Atividade"}</strong><Status value={item.status} /></div>
                          <small>Indicada em {dateTime(item.createdAt)}</small>
                          {(indicatedByAssignment.get(item.id)?.length ?? 0) > 0 && (
                            <small>{indicatedByAssignment.get(item.id)?.length} sessões iniciadas · consulte o histórico</small>
                          )}
                        </div>
                      </div>
                      {(indicatedByAssignment.get(item.id)?.length ?? 0) > 0 && (
                        <SessionHistory sessions={indicatedByAssignment.get(item.id) ?? []} label="Consultar execuções anteriores" />
                      )}
                      {(abandonedIndicatedByAssignment.get(item.id)?.length ?? 0) > 0 && (
                        <SessionHistory sessions={abandonedIndicatedByAssignment.get(item.id) ?? []} label="Sessões encerradas sem conclusão" />
                      )}
                    </article>
                  ))}
                </div>
              </details>
            )}
            {!sessions.loading && !sessions.error && !assignments.loading && orphanedIndicatedProgress.length > 0 && (
              <details className="patient-tools-archived-section">
                <summary>Execuções de indicações anteriores ({orphanedIndicatedProgress.length})</summary>
                <SessionHistory sessions={orphanedIndicatedProgress} label="Consultar execuções" />
              </details>
            )}
            {!sessions.loading && !sessions.error && limitedHistory && (
              <p className="patient-tools-history-note">A consulta apresenta as 50 sessões mais recentes. Algumas execuções anteriores podem não estar incluídas.</p>
            )}
          </section>
        </div>
      )}

      {tab === "completed" && (
        <div id="patient-tools-panel-completed" role="tabpanel" aria-labelledby="patient-tools-tab-completed" className="patient-tools-tab-panel">
          <section className="patient-tool-section" aria-labelledby="patient-tool-completed-title">
            <div className="patient-tool-section-heading">
              <div><div className="eyebrow">SEU HISTÓRICO DE ATIVIDADES</div><h2 id="patient-tool-completed-title">Atividades concluídas</h2></div>
              <p>Práticas breves ficam no histórico por data. Respostas e materiais gerados continuam disponíveis para consulta.</p>
            </div>
            <Resource {...sessions} loadingVariant="list">
              {!completed.length ? (
                <Empty title="Nenhuma atividade concluída">As práticas concluídas aparecerão aqui.</Empty>
              ) : (
                <div className="patient-tools-grouped-list">
                  {completedGroups.map((group) => {
                    const latest = group.items[0];
                    // Só permite refazer quando existe uma versão atualmente disponível.
                    const guided = self.data?.find((tool) => tool.definition.code === latest.toolCode);
                    const reusable = activeAssignments.find((item) => item.toolCode === latest.toolCode && item.allowReuse && !(indicatedByAssignment.get(item.id)?.length));
                    const retryVersionId = guided?.toolVersionId ?? reusable?.toolVersionId;
                    const recentContent = group.items.find((item) => item.hasSavedContent);
                    return (
                      <article className="patient-tools-grouped-card" key={group.key}>
                        <div className="patient-tools-grouped-main">
                          <span className="tool-catalog-icon patient-tools-completed-icon" aria-hidden="true"><CheckCircle2 size={19} /></span>
                          <div className="patient-tools-grouped-text">
                            <strong>{group.name}</strong>
                            <small>Última conclusão em {dateTime(latest.completedAt ?? latest.startedAt)}</small>
                            <span className="patient-tools-grouped-count">{group.items.length} {group.items.length === 1 ? "realização" : "realizações"} nos registros carregados</span>
                            {group.items.some((item) => item.hasSavedContent) && (
                              <span className="patient-tools-saved-content"><Save size={13} aria-hidden="true" /> Há respostas ou materiais salvos para consultar</span>
                            )}
                          </div>
                          <div className="patient-tools-grouped-actions">
                            <Link className="patient-tools-grouped-action" href={`/app/ferramentas/sessoes/${latest.id}`}>
                              {latest.hasSavedContent ? "Ver respostas" : "Ver última"} <ArrowRight size={17} aria-hidden="true" />
                            </Link>
                            {recentContent && recentContent.id !== latest.id && (
                              <Link className="patient-tools-grouped-action" href={`/app/ferramentas/sessoes/${recentContent.id}`}>
                                Ver respostas salvas <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            )}
                            {retryVersionId && (
                              <Button variant="outline" disabled={busy === retryVersionId}
                                onClick={() => void start(retryVersionId, guided ? undefined : reusable?.id)}>
                                <RotateCcw size={15} aria-hidden="true" /> Refazer
                              </Button>
                            )}
                          </div>
                        </div>
                        <SessionHistory sessions={group.items.slice(1)} label="Consultar outras realizações" />
                      </article>
                    );
                  })}
                </div>
              )}
            </Resource>
            {!sessions.loading && !sessions.error && limitedHistory && (
              <p className="patient-tools-history-note">Exibindo até 50 sessões recebidas nesta consulta. Outras execuções podem não estar incluídas.</p>
            )}
          </section>
          <section className="patient-tools-materials-section" aria-label="Materiais salvos">
            <ArtifactsList resource={artifacts} canArchive />
          </section>
        </div>
      )}

    </div>
  );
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
