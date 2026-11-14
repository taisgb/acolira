"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProfessionalPatientTools.module.css";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, Play, ClipboardCheck, CalendarDays, CheckCircle2, ListChecks, PencilLine, XCircle } from "lucide-react";
import { libraryPresentation } from "@/features/therapeutic-tools/model/library-presentation";
import { PatientToolChooser } from "@/features/professional/tools/components/PatientToolChooser";
import { api } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSessionSummary } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { ArtifactsList } from "@/features/therapeutic-tools/components/ArtifactsList";
import { localDateTime } from "@/features/therapeutic-tools/lib/localDateTime";
import { ToolAssignmentForm } from "@/features/professional/tools/components/ToolAssignmentForm";

function labelForStatus(status: string) {
  return status === "IN_PROGRESS" ? "Em andamento" : status === "COMPLETED" ? "Concluída" : status === "ABANDONED" ? "Encerrada" : status;
}

function ProfessionalToolIcon({ code }: { code: string }) {
  const Icon = libraryPresentation(code).icon;
  return <span className={withStyles(viewStyles, "professional-tool-icon")} aria-hidden="true"><Icon size={20} strokeWidth={1.8}/></span>;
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
      <div className={withStyles(viewStyles, "professional-tools-view patient-activities-v2")}>
        {toolToAssign ? (
          <section aria-label="Configurar ferramenta para este paciente">
            <div className={withStyles(viewStyles, "patient-tool-assignment-back")}>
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
    <div className={withStyles(viewStyles, "professional-tools-view patient-activities-v2")}>
      <header className={withStyles(viewStyles, "patient-activities-intro")}>
        <div>
          <div className={withStyles(viewStyles, "eyebrow")}>ACOMPANHAMENTO TERAPÊUTICO</div>
          <h2>Atividades do paciente</h2>
          <p>Consulte as indicações, acompanhe as atividades realizadas e acesse os materiais compartilhados.</p>
        </div>
        <Button type="button" onClick={() => { setToolToAssign(null); setSelectingTool(true); }}><ClipboardCheck size={17} aria-hidden="true"/> Indicar ferramenta</Button>
      </header>
      {error && <Message error>{error}</Message>}

      <section className={withStyles(viewStyles, "professional-tool-section")} aria-labelledby="professional-assigned-tools-title">
        <div className={withStyles(viewStyles, "professional-tool-section-heading")}>
          <div className={withStyles(viewStyles, "patient-activities-section-title")}>
            <span className={withStyles(viewStyles, "patient-activities-heading-icon")} aria-hidden="true"><ListChecks size={19}/></span>
            <div>
              <h3 id="professional-assigned-tools-title">Ferramentas indicadas</h3>
              <p>Indicações realizadas para este acompanhamento e suas condições de disponibilidade.</p>
            </div>
          </div>
        </div>
        <div className={withStyles(viewStyles, "patient-activities-filter")} role="group" aria-label="Filtrar indicações">
          {([
            ["ALL", "Todas"],
            ["ACTIVE", "Ativas"],
            ["OTHER", "Encerradas"],
          ] as const).map(([id, label]) => (
            <button type="button" key={id} className={withStyles(viewStyles, assignmentFilter === id ? "is-selected" : "")} aria-pressed={assignmentFilter === id} onClick={() => setAssignmentFilter(id)}>{label}</button>
          ))}
        </div>
        <Resource {...assignments} loadingVariant="list">
          {!assignments.data?.length ? <Empty title="Nenhuma ferramenta indicada">Indique uma atividade pela Biblioteca Terapêutica para iniciar o acompanhamento.</Empty> :
            !visibleAssignments.length ? <p className={withStyles(viewStyles, "patient-activities-empty-filter")}>Não há indicações nesse filtro.</p> : (
              <div className={withStyles(viewStyles, "professional-assignment-list")}>
                {visibleAssignments.map((a) => (
                  <article className={withStyles(viewStyles, "professional-assignment-item")} key={a.id}>
                    <div className={withStyles(viewStyles, "professional-assignment-main")}>
                      <ProfessionalToolIcon code={a.toolCode}/>
                      <div className={withStyles(viewStyles, "patient-activities-row-content")}>
                        <div className={withStyles(viewStyles, "professional-assignment-title")}>
                          <strong>{a.toolName || "Atividade indicada"}</strong>
                          <span className={withStyles(viewStyles, `patient-activity-status patient-activity-status--${a.status.toLowerCase()}`)}>{assignmentLabel(a.status)}</span>
                        </div>
                        <p className={withStyles(viewStyles, "patient-activities-dates")}><CalendarDays size={13} aria-hidden="true"/> Disponível desde {dateTime(a.availableFrom)}{a.availableUntil ? ` · até ${dateTime(a.availableUntil)}` : ""}</p>
                        <p className={withStyles(viewStyles, "patient-activities-reuse")}>{a.allowReuse ? "Pode ser reutilizada" : "Uso único"}</p>
                        {a.customInstruction && <div className={withStyles(viewStyles, "professional-assignment-guidance")}><span>Orientação enviada</span><p>{a.customInstruction}</p></div>}
                      </div>
                    </div>
                    {a.status === "ACTIVE" && (
                      <div className={withStyles(viewStyles, "professional-assignment-actions")}>
                        <details className={withStyles(viewStyles, "assignment-details")}>
                          <summary><PencilLine size={15} aria-hidden="true"/> Editar indicação</summary>
                          <form className={withStyles(viewStyles, "stack assignment-edit-form")} onSubmit={(e) => void edit(a, e)}>
                            <label>Orientação para o paciente<textarea name="customInstruction" defaultValue={a.customInstruction || ""} maxLength={500} placeholder="Opcional: orientação breve que acompanha a atividade."/></label>
                            <div className={withStyles(viewStyles, "grid-two")}>
                              <label>Disponível a partir de<input name="availableFrom" type="datetime-local" defaultValue={localDateTime(a.availableFrom)} required /></label>
                              <label>Disponível até<input name="availableUntil" type="datetime-local" defaultValue={localDateTime(a.availableUntil)} /></label>
                            </div>
                            <label className={withStyles(viewStyles, "checkbox-label")}><input name="allowReuse" type="checkbox" defaultChecked={a.allowReuse}/> Permitir reutilização</label>
                            <Button type="submit" variant="outline" size="sm" disabled={busy !== null}>{busy === a.id ? "Salvando…" : "Salvar alterações"}</Button>
                          </form>
                        </details>
                        <Button type="button" variant="ghost" size="sm" className={withStyles(viewStyles, "patient-activities-cancel")} disabled={busy !== null} onClick={() => void cancel(a.id)}><XCircle size={15} aria-hidden="true"/> Cancelar indicação</Button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
        </Resource>
      </section>

      <section className={withStyles(viewStyles, "professional-tool-section")} aria-labelledby="professional-tool-sessions-title">
        <div className={withStyles(viewStyles, "professional-tool-section-heading")}>
          <div className={withStyles(viewStyles, "patient-activities-section-title")}>
            <span className={withStyles(viewStyles, "patient-activities-heading-icon")} aria-hidden="true"><Play size={18}/></span>
            <div>
              <h3 id="professional-tool-sessions-title">Atividades iniciadas</h3>
              <p>Execuções iniciadas pelo paciente, incluindo atividades em andamento, concluídas ou encerradas.</p>
            </div>
          </div>
        </div>
        <div className={withStyles(viewStyles, "patient-activities-filter")} role="group" aria-label="Filtrar atividades iniciadas">
          {([
            ["ALL", "Todas"],
            ["IN_PROGRESS", "Em andamento"],
            ["COMPLETED", "Concluídas"],
            ["ABANDONED", "Encerradas"],
          ] as const).map(([id, label]) => (
            <button type="button" key={id} className={withStyles(viewStyles, sessionFilter === id ? "is-selected" : "")} aria-pressed={sessionFilter === id} onClick={() => setSessionFilter(id)}>{label}</button>
          ))}
        </div>
        <Resource {...sessions} loadingVariant="list">
          {!sessions.data?.length ? <Empty title="Nenhuma atividade iniciada">Quando o paciente iniciar uma atividade, ela aparecerá aqui.</Empty> :
            !visibleSessions.length ? <p className={withStyles(viewStyles, "patient-activities-empty-filter")}>Não há atividades nesse filtro.</p> : (
              <div className={withStyles(viewStyles, "professional-tool-session-list")}>
                {visibleSessions.map((session) => (
                  <Link href={`/app/ferramentas/sessoes/${session.id}?professional=1`} className={withStyles(viewStyles, "professional-tool-session-row")} key={session.id}>
                    <ProfessionalToolIcon code={session.toolCode}/>
                    <span className={withStyles(viewStyles, "patient-activities-row-content")}>
                      <strong>{session.toolName || "Atividade"}</strong>
                      <small>Iniciada em {dateTime(session.startedAt)}</small>
                    </span>
                    <span className={withStyles(viewStyles, `patient-activity-status patient-activity-status--${session.status.toLowerCase()}`)}>{labelForStatus(session.status)}</span>
                    <ArrowRight size={18} aria-hidden="true" className={withStyles(viewStyles, "patient-activities-arrow")}/>
                  </Link>
                ))}
              </div>
            )}
        </Resource>
      </section>
      <ArtifactsList resource={artifacts}/>
      <p className={withStyles(viewStyles, "patient-activities-privacy-note")}><CheckCircle2 size={15} aria-hidden="true"/> Exibimos somente informações das atividades acessíveis no vínculo com este paciente.</p>
      {confirmation.dialog}
    </div>
  );
}
