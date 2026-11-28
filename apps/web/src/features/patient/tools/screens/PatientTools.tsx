"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientTools.module.css";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Clock, Play, RotateCcw, Save, Archive, ClipboardCheck, CheckCircle2, Sprout, MoreHorizontal } from "lucide-react";
import { libraryPresentation } from "@/features/therapeutic-tools/model/library-presentation";
import { groupByTool, partitionToolSessions, type PatientToolHistorySession } from "@/features/therapeutic-tools/model/patient-tool-history";
import { api } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSession } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { useResource } from "@/shared/hooks/useResource";
import { SessionHistory } from "@/features/patient/tools/components/SessionHistory";
import { toolIllustration } from "@/features/patient/tools/model/toolIllustration";
import { ArtifactsList } from "@/features/therapeutic-tools/components/ArtifactsList";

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
    <div className={withStyles(viewStyles, "patient-tools-page patient-tools-redesign")}>
      <Header
        eyebrow="FERRAMENTAS"
        title="Práticas e atividades"
        description="Escolha uma prática para este momento ou acompanhe o que já foi indicado para você."
      />

      <div
        className={withStyles(viewStyles, "tabs patient-tool-tabs patient-tools-redesign-tabs")}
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
              className={withStyles(viewStyles, tab === section.id ? "tab-active" : "")}
              onClick={() => setTab(section.id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{section.label}</span>
              {section.count !== null && <span className={withStyles(viewStyles, "patient-tools-tab-count")} aria-label={`${section.count} itens carregados`}>{section.count >= 50 ? "50+" : section.count}</span>}
            </button>
          );
        })}
      </div>

      {(tab === "self" || tab === "assigned") && (
        <div className={withStyles(viewStyles, "patient-tools-search-area")}>
          <label htmlFor="patient-tool-search" className={withStyles(viewStyles, "patient-tools-search-label")}>Buscar atividades</label>
          <input id="patient-tool-search" type="search" value={toolSearch} maxLength={100}
            placeholder="Buscar ferramentas ou objetivos" onChange={(event) => setToolSearch(event.target.value)} />
        </div>
      )}

      {error && <Message error>{error}</Message>}

      {tab === "self" && (
        <div id="patient-tools-panel-self" role="tabpanel" aria-labelledby="patient-tools-tab-self" className={withStyles(viewStyles, "patient-tools-tab-panel")}>
          <section className={withStyles(viewStyles, "patient-tool-section")} aria-labelledby="self-guided-tools-title">
            <div className={withStyles(viewStyles, "patient-tool-section-heading")}>
              <div>
                <div className={withStyles(viewStyles, "eyebrow")}>PRÁTICAS AUTOGUIADAS</div>
                <h2 id="self-guided-tools-title">Práticas para o seu momento</h2>
              </div>
              <p>Exercícios que você pode iniciar por conta própria, no seu ritmo.</p>
            </div>
            <Resource {...self} loadingVariant="list">
              {!matchingSelf.length ? (
                <Empty title="Nenhuma prática disponível">As práticas disponíveis para sua conta aparecerão aqui.</Empty>
              ) : (
                <div className={withStyles(viewStyles, "tool-catalog-grid patient-tools-catalog-grid")}>
                  {matchingSelf.map((tool) => {
                    const Icon = libraryPresentation(tool.definition.code).icon;
                    const progressGroup = selfProgressGroups.find((group) => group.key === tool.definition.code);
                    const progress = progressGroup?.items[0];
                    const ended = abandonedSelfGroups.find((group) => group.key === tool.definition.code);
                    const completionCount = completedSelfCounts.get(tool.definition.code) ?? 0;
                    return (
                      <article className={withStyles(viewStyles, "tool-catalog-item patient-tools-practice")} key={tool.id}>
                        {toolIllustration(tool.definition.name) ? (
                          <Image className={withStyles(viewStyles, "patient-tool-illustration")} src={toolIllustration(tool.definition.name)!} alt="" width={120} height={120} />
                        ) : <span className={withStyles(viewStyles, "tool-catalog-icon patient-tools-practice-icon")} aria-hidden="true"><Icon size={28} /></span>}
                        <div className={withStyles(viewStyles, "tool-catalog-copy")}>
                          <h3>{tool.definition.name}</h3>
                          <p title={tool.definition.description}>{tool.definition.description}</p>
                          {completionCount > 0 && (
                            <small className={withStyles(viewStyles, "patient-tools-practice-done")} title="Contagem de conclusões no histórico carregado (até 50 execuções recentes)">
                              <CheckCircle2 size={13} aria-hidden="true" />
                              Realizada {completionCount} {completionCount === 1 ? "vez" : "vezes"}
                            </small>
                          )}
                        </div>
                        <div className={withStyles(viewStyles, "patient-tools-practice-footer")}>
                          <span className={withStyles(viewStyles, "patient-tools-duration")}><Clock size={14} aria-hidden="true" /> {tool.definition.estimatedDuration}</span>
                          <div className={withStyles(viewStyles, "patient-tools-practice-actions")}>
                            {progress ? (
                              <>
                                <Button variant="outline" className={withStyles(viewStyles, "patient-tools-secondary-pill")} disabled={busy === tool.toolVersionId} onClick={() => void start(tool.toolVersionId)}>
                                  Nova prática
                                </Button>
                                <Link className={withStyles(viewStyles, "patient-tools-primary-pill")} href={`/app/ferramentas/sessoes/${progress.id}`}>
                                  <Play size={16} aria-hidden="true" /> Retomar
                                </Link>
                              </>
                            ) : (
                              <Button className={withStyles(viewStyles, "patient-tools-primary-pill")} disabled={busy === tool.toolVersionId} onClick={() => void start(tool.toolVersionId)}>
                                <Play size={16} aria-hidden="true" /> Iniciar
                              </Button>
                            )}
                          </div>
                        </div>
                        {(progressGroup && progressGroup.items.length > 1 || ended) && (
                          <details className={withStyles(viewStyles, "patient-tools-card-history")}>
                            <summary title="Outras execuções" aria-label={`Outras execuções de ${tool.definition.name}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                            <div className={withStyles(viewStyles, "patient-tools-card-history-panel")}>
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
        <div id="patient-tools-panel-assigned" role="tabpanel" aria-labelledby="patient-tools-tab-assigned" className={withStyles(viewStyles, "patient-tools-tab-panel")}>
          <section className={withStyles(viewStyles, "patient-tool-section")} aria-labelledby="assigned-tools-title">
            <div className={withStyles(viewStyles, "patient-tool-section-heading")}>
              <div><div className={withStyles(viewStyles, "eyebrow")}>INDICADAS PARA VOCÊ</div><h2 id="assigned-tools-title">Atividades indicadas</h2></div>
              <p>Indicações recebidas e sessões em andamento, sem misturar as práticas autoguiadas.</p>
            </div>
            <Resource {...assignments} loadingVariant="list">
              {!matchingAssignments.length ? (
                <Empty title="Nenhuma indicação ativa">Novas indicações aparecerão aqui. As anteriores continuam disponíveis no histórico abaixo.</Empty>
              ) : (
                <div className={withStyles(viewStyles, "assigned-tools-list patient-tools-assignments")}>
                  {matchingAssignments.map((a) => {
                    const Icon = libraryPresentation(a.toolCode).icon;
                    const ongoing = indicatedByAssignment.get(a.id) ?? [];
                    const ended = abandonedIndicatedByAssignment.get(a.id) ?? [];
                    const latestOngoing = ongoing[0];
                    return (
                      <article className={withStyles(viewStyles, "assigned-tool-item patient-tools-indicated-card")} key={a.id}>
                        {toolIllustration(a.toolName) ? (
                          <Image className={withStyles(viewStyles, "patient-tool-illustration")} src={toolIllustration(a.toolName)!} alt="" width={120} height={120} />
                        ) : <span className={withStyles(viewStyles, "tool-catalog-icon assigned-tool-icon")} aria-hidden="true"><Icon size={28} /></span>}
                        <div className={withStyles(viewStyles, "assigned-tool-copy")}>
                          <div className={withStyles(viewStyles, "assigned-tool-heading")}><strong>{a.toolName || "Atividade indicada"}</strong><Status value={a.status} /></div>
                          {a.customInstruction && <p className={withStyles(viewStyles, "assigned-tool-guidance")}>{a.customInstruction}</p>}
                          <small>Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</small>
                          {(completedAssignmentCounts.get(a.id) ?? 0) > 0 && (
                            <small className={withStyles(viewStyles, "patient-tools-practice-done")} title="Contagem de conclusões no histórico carregado (até 50 execuções recentes)">
                              <CheckCircle2 size={13} aria-hidden="true" /> Realizada {completedAssignmentCounts.get(a.id)} {completedAssignmentCounts.get(a.id) === 1 ? "vez" : "vezes"}
                            </small>
                          )}
                          {ongoing.length > 0 && <small className={withStyles(viewStyles, "patient-tools-practice-done")}>{ongoing.length} {ongoing.length === 1 ? "execução" : "execuções"} em andamento</small>}
                        </div>
                        <div className={withStyles(viewStyles, "patient-tools-assignment-actions")}>
                          {latestOngoing ? (
                            <Link className={withStyles(viewStyles, "patient-tools-primary-pill")} href={`/app/ferramentas/sessoes/${latestOngoing.id}`}>
                              <Play size={16} aria-hidden="true" /> Retomar
                            </Link>
                          ) : (
                            <Button disabled={busy === a.toolVersionId} onClick={() => void start(a.toolVersionId, a.id)} className={withStyles(viewStyles, "patient-tools-primary-pill tool-start-action")}>
                              <Play size={16} aria-hidden="true" /> Iniciar
                            </Button>
                          )}
                        </div>
                        {(ongoing.length > 1 || ended.length > 0) && (
                          <details className={withStyles(viewStyles, "patient-tools-card-history")}>
                            <summary title="Outras execuções" aria-label={`Outras execuções de ${a.toolName || "atividade indicada"}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                            <div className={withStyles(viewStyles, "patient-tools-card-history-panel")}>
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
              <details className={withStyles(viewStyles, "patient-tools-archived-section")}>
                <summary>Indicações anteriores ({previousAssignments.length})</summary>
                <div className={withStyles(viewStyles, "assigned-tools-list patient-tools-assignments")}>
                  {previousAssignments.map((item) => (
                    <article className={withStyles(viewStyles, "assigned-tool-item")} key={item.id}>
                      <div className={withStyles(viewStyles, "assigned-tool-main")}>
                        <span className={withStyles(viewStyles, "tool-catalog-icon assigned-tool-icon")} aria-hidden="true"><Archive size={19} /></span>
                        <div className={withStyles(viewStyles, "assigned-tool-copy")}>
                          <div className={withStyles(viewStyles, "assigned-tool-heading")}><strong>{item.toolName || "Atividade"}</strong><Status value={item.status} /></div>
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
              <details className={withStyles(viewStyles, "patient-tools-archived-section")}>
                <summary>Execuções de indicações anteriores ({orphanedIndicatedProgress.length})</summary>
                <SessionHistory sessions={orphanedIndicatedProgress} label="Consultar execuções" />
              </details>
            )}
            {!sessions.loading && !sessions.error && limitedHistory && (
              <p className={withStyles(viewStyles, "patient-tools-history-note")}>A consulta apresenta as 50 sessões mais recentes. Algumas execuções anteriores podem não estar incluídas.</p>
            )}
          </section>
        </div>
      )}

      {tab === "completed" && (
        <div id="patient-tools-panel-completed" role="tabpanel" aria-labelledby="patient-tools-tab-completed" className={withStyles(viewStyles, "patient-tools-tab-panel")}>
          <section className={withStyles(viewStyles, "patient-tool-section")} aria-labelledby="patient-tool-completed-title">
            <div className={withStyles(viewStyles, "patient-tool-section-heading")}>
              <div><div className={withStyles(viewStyles, "eyebrow")}>SEU HISTÓRICO DE ATIVIDADES</div><h2 id="patient-tool-completed-title">Atividades concluídas</h2></div>
              <p>Práticas breves ficam no histórico por data. Respostas e materiais gerados continuam disponíveis para consulta.</p>
            </div>
            <Resource {...sessions} loadingVariant="list">
              {!completed.length ? (
                <Empty title="Nenhuma atividade concluída">As práticas concluídas aparecerão aqui.</Empty>
              ) : (
                <div className={withStyles(viewStyles, "patient-tools-grouped-list")}>
                  {completedGroups.map((group) => {
                    const latest = group.items[0];
                    // Só permite refazer quando existe uma versão atualmente disponível.
                    const guided = self.data?.find((tool) => tool.definition.code === latest.toolCode);
                    const reusable = activeAssignments.find((item) => item.toolCode === latest.toolCode && item.allowReuse && !(indicatedByAssignment.get(item.id)?.length));
                    const retryVersionId = guided?.toolVersionId ?? reusable?.toolVersionId;
                    const recentContent = group.items.find((item) => item.hasSavedContent);
                    return (
                      <article className={withStyles(viewStyles, "patient-tools-grouped-card")} key={group.key}>
                        <div className={withStyles(viewStyles, "patient-tools-grouped-main")}>
                          <span className={withStyles(viewStyles, "tool-catalog-icon patient-tools-completed-icon")} aria-hidden="true"><CheckCircle2 size={19} /></span>
                          <div className={withStyles(viewStyles, "patient-tools-grouped-text")}>
                            <strong>{group.name}</strong>
                            <small>Última conclusão em {dateTime(latest.completedAt ?? latest.startedAt)}</small>
                            <span className={withStyles(viewStyles, "patient-tools-grouped-count")}>{group.items.length} {group.items.length === 1 ? "realização" : "realizações"} nos registros carregados</span>
                            {group.items.some((item) => item.hasSavedContent) && (
                              <span className={withStyles(viewStyles, "patient-tools-saved-content")}><Save size={13} aria-hidden="true" /> Há respostas ou materiais salvos para consultar</span>
                            )}
                          </div>
                          <div className={withStyles(viewStyles, "patient-tools-grouped-actions")}>
                            <Link className={withStyles(viewStyles, "patient-tools-grouped-action")} href={`/app/ferramentas/sessoes/${latest.id}`}>
                              {latest.hasSavedContent ? "Ver respostas" : "Ver última"} <ArrowRight size={17} aria-hidden="true" />
                            </Link>
                            {recentContent && recentContent.id !== latest.id && (
                              <Link className={withStyles(viewStyles, "patient-tools-grouped-action")} href={`/app/ferramentas/sessoes/${recentContent.id}`}>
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
              <p className={withStyles(viewStyles, "patient-tools-history-note")}>Exibindo até 50 sessões recebidas nesta consulta. Outras execuções podem não estar incluídas.</p>
            )}
          </section>
          <section className={withStyles(viewStyles, "patient-tools-materials-section")} aria-label="Materiais salvos">
            <ArtifactsList resource={artifacts} canArchive />
          </section>
        </div>
      )}

    </div>
  );
}
