"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./CareGoals.module.css";
import { CareGoalEditor } from "@/features/goals/components/CareGoalEditor";
import { GoalDailyCheckin,GoalWeeklyOverview,isCheckinGoal } from "@/features/goals/components/GoalDailyCheckin";
import { useState } from "react";
import { GoalEvolution } from "@/features/goals/components/GoalEvolution";
import { ProfessionalGoalsDashboard } from "@/features/professional/goals/components/ProfessionalGoalsDashboard";
import { GoalVisualIcon } from "@/features/goals/model/goal-visuals";
import { ArrowRight, ChevronDown, Target } from "lucide-react";
import type { CareGoal } from "@/lib/types";
import { api } from "@/lib/api";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
const statuses = {
  PROPOSED: "Aguardando aceite",
  ACTIVE: "Em acompanhamento",
  DECLINED: "Recusada",
  WITHDRAWN: "Compartilhamento retirado",
  COMPLETED: "Concluída",
};
export function CareGoals({ patientId, showEmpty = false, view = "manage" }: { patientId?: string; showEmpty?: boolean; view?: "manage" | "summary" }) {
  const canManage = view === "manage";
  const data = useResource<CareGoal[]>(
      patientId ? `/psychologist/patients/${patientId}/goals` : "/care-goals",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [editor,setEditor] = useState<CareGoal | "new" | null>(null);
  async function mutate(path: string, method: "POST" | "PATCH", body: unknown) {
    setError("");
    setBusy(true);
    try {
      await api(path, method, body);
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!patientId && !showEmpty && !data.loading && !data.error && !data.data?.length)
    return null;
  if(canManage && patientId && editor) return <CareGoalEditor key={editor==="new"?"new":editor.id} patientId={patientId} goal={editor==="new"?null:editor} onCancel={()=>setEditor(null)} onSaved={()=>{setEditor(null);data.reload();}}/>;
  // A gestão da psicóloga usa uma superfície independente e compacta.
  // O ramo `view="summary"` abaixo permanece intacto para os relatórios/PDF.
  if (canManage && patientId) return <ProfessionalGoalsDashboard
    goals={data.data ?? []}
    loading={data.loading}
    loadError={data.error}
    actionError={error}
    busy={busy}
    onRetry={data.reload}
    onCreate={() => setEditor("new")}
    onEdit={goal => setEditor(goal)}
    onComplete={goal => void mutate(`/care-goals/${goal.id}`, "PATCH", {status: "COMPLETED", expectedVersion: goal.version})}
  />;
  return (
    <Card>
      <h2>Metas de acompanhamento</h2>
      <p className={withStyles(viewStyles, "hint")}>
        {!canManage ? "Metas e registros compartilhados para consulta." : patientId
          ? "Proponha metas por frequência, ação, comportamento, tempo ou reflexão. O paciente aceita a proposta antes de compartilhar registros."
          : "Objetivos propostos por quem acompanha você. Seus registros são compartilhados após o aceite; você pode retirar esse compartilhamento."}
      </p>
      {error ? <Message error>{error}</Message> : null}
      {canManage && patientId && !data.loading && !data.error && <Button onClick={()=>setEditor("new")}>Nova meta</Button>}
      <Resource {...data}>
        {data.data?.length ? (
          data.data.map((g) => (
            <section className={withStyles(viewStyles, "analysis-insight")} key={g.id}>
              <div className={withStyles(viewStyles, "goal-list-heading")}><div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}><GoalVisualIcon visual={g.visual} badgeSize={36} size={19}/><h3>{g.title}</h3></div>{canManage && patientId && (g.status==="PROPOSED" || g.status==="ACTIVE") && <Button variant="outline" disabled={busy} onClick={()=>setEditor(g)}>Editar meta</Button>}</div>
              <p>
                {g.measurement} {g.trackingType==="FREQUENCY"?`· ${g.frequencyTarget} dias por semana`:g.trackingType==="ACTION"?"· Ação pontual":g.trackingType==="BEHAVIORAL"?"· Prática comportamental":g.trackingType==="QUALITATIVE"?"· Acompanhamento qualitativo":`· ${g.unit}`}
              </p>
              <p className={withStyles(viewStyles, "hint")}>
                {statuses[g.status]}{isCheckinGoal(g)?" · Check-ins por data":g.trackingType==="QUALITATIVE"?" · Sem pontuação":` · Referência: ${g.baseline??"—"} · Meta: ${g.target??"—"}`}
              </p>
              {g.guidance ? <p className={withStyles(viewStyles, "hint")}>Orientações: {g.guidance}</p> : null}
              {patientId && isCheckinGoal(g) && <GoalWeeklyOverview goal={g}/>}
              {patientId && isCheckinGoal(g) && <p className={withStyles(viewStyles, "hint")}>{g.observations.filter(o=>"kind" in o&&o.kind==="CHECKIN"&&o.outcome==="DONE").length} check-in(s) com realização registrada. Os demais registros não são considerados fracassos.</p>}
              {patientId && canManage && <GoalEvolution goal={g} />}
              {view === "summary" ? <GoalSummaryRecords goal={g}/> : <GoalObservationHistory goal={g} />}
              {canManage && !patientId && g.status === "PROPOSED" ? (
                <div className={withStyles(viewStyles, "row")}>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "ACTIVE",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Aceitar e compartilhar valores
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "DECLINED",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Recusar
                  </Button>
                </div>
              ) : null}
              {canManage && !patientId &&
              (g.status === "ACTIVE" || g.status === "COMPLETED") ? (
                <>
                  {g.status === "ACTIVE" ? isCheckinGoal(g) ? <GoalDailyCheckin goal={g} disabled={busy} afterSave={()=>data.reload()}/> : g.trackingType === "QUALITATIVE" ? (
                    <form className={withStyles(viewStyles, "stack")} onSubmit={event=>{
                      event.preventDefault(); const fields=new FormData(event.currentTarget);
                      void mutate(`/care-goals/${g.id}/observations`,"POST",{
                        kind:"QUALITATIVE",outcome:String(fields.get("outcome")),note:String(fields.get("note")||"").trim()||null,
                      });
                    }}>
                      <fieldset><legend>Como foi sua experiência?</legend>
                        <label><input type="radio" name="outcome" value="PRACTICED" required /> Consegui praticar</label>
                        <label><input type="radio" name="outcome" value="DIFFICULT" /> Tive dificuldades</label>
                        <label><input type="radio" name="outcome" value="NOT_TODAY" /> Não consegui hoje</label>
                      </fieldset>
                      <label>Reflexão (opcional)<textarea name="note" maxLength={500} rows={3}/></label>
                      <Button type="submit" disabled={busy}>Salvar experiência</Button>
                    </form>
                  ) : (
                    <form className={withStyles(viewStyles, "row")} onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);void mutate(`/care-goals/${g.id}/observations`,"POST",{value:Number(fields.get("value"))});}}>
                      <label>Valor observado ({g.unit}) <input name="value" type="number" step="any" min={-1000000} max={1000000} required /></label>
                      <Button type="submit" disabled={busy}>Registrar</Button>
                    </form>
                  ) : null}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "WITHDRAWN",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Retirar compartilhamento
                  </Button>
                </>
              ) : null}
              {canManage && patientId && g.status === "ACTIVE" ? (
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() =>
                    void mutate(`/care-goals/${g.id}`, "PATCH", {
                      status: "COMPLETED",
                      expectedVersion: g.version,
                    })
                  }
                >
                  Concluir meta
                </Button>
              ) : null}
            </section>
          ))
        ) : (
          <p>Nenhuma meta disponível.</p>
        )}
      </Resource>
    </Card>
  );
}


/** No modo resumo/PDF, os registros permanecem completos e sempre visíveis. */
function GoalSummaryRecords({goal}:{goal:CareGoal}) {
  if(!goal.observations.length)return null;
  return <section aria-label={`Registros compartilhados da meta ${goal.title}`}>
    <h4>Registros ({goal.observations.length})</h4>
    <div className={withStyles(viewStyles, "table-scroll")}><table><thead><tr><th>Data</th><th>Registro</th></tr></thead><tbody>
      {[...goal.observations].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(o=><tr key={o.id}>
        <td>{new Date(o.createdAt).toLocaleString("pt-BR")}</td>
        <td>{"kind" in o && o.kind==="CHECKIN" ? <>{({DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"} as const)[o.outcome]} ({o.date}){o.note?<p>{o.note}</p>:null}</> : "kind" in o && o.kind==="QUALITATIVE" ? <>{o.outcome==="PRACTICED"?"Consegui praticar":o.outcome==="DIFFICULT"?"Tive dificuldades":"Não consegui hoje"}{o.note?<p>{o.note}</p>:null}</> : <>{o.value} {goal.unit}</>}</td>
      </tr>)}
    </tbody></table></div>
  </section>;
}

/** Paginação visual: sem alterar o contrato, o acesso ou registros. */
function GoalObservationHistory({goal}:{goal:CareGoal}) {
  const [page,setPage]=useState(1);
  const pageSize=8;
  const observations=[...goal.observations].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  if (!observations.length) return <p className={withStyles(viewStyles, "hint")}>Ainda não há registros para esta meta.</p>;
  const pages=Math.max(1,Math.ceil(observations.length/pageSize));
  const safePage=Math.min(page,pages);
  return <details className={withStyles(viewStyles, "goal-history-panel")}>
    <summary>Histórico de registros ({observations.length})</summary>
    <div className={withStyles(viewStyles, "table-scroll")}><table><thead><tr><th>Data</th><th>Registro</th></tr></thead><tbody>
      {observations.slice((safePage-1)*pageSize,safePage*pageSize).map(o=><tr key={o.id}>
        <td>{new Date(o.createdAt).toLocaleString("pt-BR")}</td>
        <td>{"kind" in o && o.kind==="CHECKIN" ? <>{({DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"} as const)[o.outcome]} ({o.date}){o.note?<p>{o.note}</p>:null}</> : "kind" in o && o.kind==="QUALITATIVE" ? <>{o.outcome==="PRACTICED"?"Consegui praticar":o.outcome==="DIFFICULT"?"Tive dificuldades":"Não consegui hoje"}{o.note?<p>{o.note}</p>:null}</> : <>{o.value} {goal.unit}</>}</td>
      </tr>)}
    </tbody></table></div>
    {pages>1&&<nav className={withStyles(viewStyles, "goal-history-pagination")} aria-label={`Páginas do histórico de ${goal.title}`} style={{display:"flex",gap:12,alignItems:"center",justifyContent:"flex-end",flexWrap:"wrap",marginTop:12}}>
      <button type="button" disabled={safePage<=1} onClick={()=>setPage(Math.max(1,safePage-1))}>Anterior</button>
      <span>Página {safePage} de {pages}</span>
      <button type="button" disabled={safePage>=pages} onClick={()=>setPage(Math.min(pages,safePage+1))}>Próxima</button>
    </nav>}
  </details>;
}

/**
 * Patient Home overview for the SAME /care-goals API used by CareGoals.
 * The baseline-to-target indicator is only displayed when a numeric target,
 * baseline and actual recorded value all exist. It is a measurement ratio,
 * NOT an assessment of mental health or clinical improvement.
 */
function measuredProgress(goal: CareGoal): number | null {
  if (goal.trackingType === "QUALITATIVE" || isCheckinGoal(goal)) return null;
  if (goal.status !== "ACTIVE" && goal.status !== "COMPLETED") return null;
  if (goal.baseline === null || goal.target === null || goal.target === goal.baseline) return null;
  const observation = goal.observations.reduce<CareGoal["observations"][number] | null>(
    (latest, item) => !latest || Date.parse(item.createdAt) > Date.parse(latest.createdAt) ? item : latest,
    null,
  );
  if (!observation || !("value" in observation)) return null;
  const ratio = ((observation.value - goal.baseline) / (goal.target - goal.baseline)) * 100;
  return Number.isFinite(ratio) ? Math.round(Math.max(0, Math.min(100, ratio))) : null;
}

export function PatientHomeGoals() {
  const goals = useResource<CareGoal[]>("/care-goals");
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function updateGoal(id: string, method: "PATCH" | "POST", path: string, body: unknown) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api(path, method, body);
      goals.reload();
    } catch (cause) {
      setError(ErrorText(cause));
    } finally {
      setBusyId(null);
    }
  }

  // Home only shows real, available goals; dedicated screens retain error handling.
  if (goals.loading || goals.error || !goals.data?.length) return null;

  const visible = showAll ? goals.data : goals.data?.slice(0, 3);
  return (
    <section className={withStyles(viewStyles, "patient-home-goals")} aria-labelledby="patient-home-goals-title">
      <div className={withStyles(viewStyles, "patient-home-goals-heading")}>
        <span className={withStyles(viewStyles, "patient-home-goals-heading-icon")} aria-hidden="true"><Target size={24} strokeWidth={1.7}/></span>
        <div className={withStyles(viewStyles, "patient-home-goals-heading-copy")}>
          <h2 id="patient-home-goals-title">Metas de acompanhamento</h2>
          <p>Objetivos combinados com sua psicóloga. Você controla o compartilhamento dos valores registrados.</p>
        </div>
        {goals.data && goals.data.length > 3 && (
          <button className={withStyles(viewStyles, "patient-home-goals-all")} type="button" aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
            {showAll ? "Mostrar menos" : "Ver todas"} <ArrowRight size={16} aria-hidden="true"/>
          </button>
        )}
      </div>
      {error && <Message error>{error}</Message>}
      {!goals.error && !goals.loading && !!goals.data?.length && (
      <div className={withStyles(viewStyles, "patient-home-goals-list")}>
        {visible?.map(goal => {
          const percentage = measuredProgress(goal);
          const latest = goal.observations.reduce<CareGoal["observations"][number] | null>(
            (current, item) => !current || Date.parse(item.createdAt) > Date.parse(current.createdAt) ? item : current,
            null,
          );
          return (
            <article className={withStyles(viewStyles, "patient-home-goal-item")} key={goal.id}>
              <div className={withStyles(viewStyles, "patient-home-goal-main")}>
                <GoalVisualIcon visual={goal.visual} badgeSize={36} size={18} className={withStyles(viewStyles, "patient-home-goal-symbol")} />
                <div className={withStyles(viewStyles, "patient-home-goal-description")}>
                  <strong>{goal.title}</strong>
                  <small>{goal.measurement} · {statuses[goal.status]}</small>
                </div>
              </div>
              <div className={withStyles(viewStyles, "patient-home-goal-measure")}>
                {percentage !== null ? (
                  <>
                    <div className={withStyles(viewStyles, "patient-home-goal-track")} role="progressbar" aria-label={`Percurso numérico da meta ${goal.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                      <span style={{ width: `${percentage}%` }}/>
                    </div>
                    <strong>{percentage}%</strong>
                  </>
                ) : (
                  <span className={withStyles(viewStyles, "patient-home-goal-no-progress")}>
                    {latest ? ("kind" in latest ? latest.kind==="CHECKIN"?`Último check-in: ${latest.date}`:`Última experiência: ${latest.outcome==="PRACTICED"?"Consegui praticar":latest.outcome==="DIFFICULT"?"Tive dificuldades":"Não consegui hoje"}` : `Último valor: ${latest.value} ${goal.unit}`) : "Sem registros"}
                  </span>
                )}
              </div>
              <details className={withStyles(viewStyles, "patient-home-goal-details")}>
                <summary aria-label={`Gerenciar meta ${goal.title}`}><ChevronDown size={18} aria-hidden="true" /></summary>
                <div className={withStyles(viewStyles, "patient-home-goal-details-body")}>
                  {goal.baseline !== null && <p>Referência inicial: {goal.baseline} {goal.unit}</p>}
                  {goal.target !== null && <p>Meta combinada: {goal.target} {goal.unit}</p>}
                  {latest && <p>Última anotação: {"kind" in latest && latest.kind==="CHECKIN" ? `Check-in ${latest.date}: ${latest.outcome}` : "kind" in latest ? `${latest.outcome=== "PRACTICED" ? "Consegui praticar" : latest.outcome === "DIFFICULT" ? "Tive dificuldades" : "Não consegui hoje"}${latest.note ? ` · ${latest.note}` : ""}` : `${latest.value} ${goal.unit}`}, em {new Date(latest.createdAt).toLocaleDateString("pt-BR")}</p>}
                  {percentage !== null && <p className={withStyles(viewStyles, "hint")}>Percentual calculado exclusivamente a partir da medida registrada em relação à referência e à meta numéricas. Não representa avaliação clínica.</p>}
                  {goal.status === "PROPOSED" && (
                    <div className={withStyles(viewStyles, "patient-home-goal-actions")}>
                      <Button disabled={busyId !== null} onClick={() => void updateGoal(goal.id, "PATCH", `/care-goals/${goal.id}`, { status:"ACTIVE", expectedVersion: goal.version })}>Aceitar e compartilhar valores</Button>
                      <Button disabled={busyId !== null} variant="outline" onClick={() => void updateGoal(goal.id, "PATCH", `/care-goals/${goal.id}`, { status:"DECLINED", expectedVersion: goal.version })}>Recusar</Button>
                    </div>
                  )}
                  {goal.status === "ACTIVE" && (isCheckinGoal(goal) ? <GoalDailyCheckin goal={goal} disabled={busyId!==null} afterSave={()=>goals.reload()}/> : goal.trackingType === "QUALITATIVE" ? (
                    <form className={withStyles(viewStyles, "patient-home-goal-register")} onSubmit={event=>{event.preventDefault();const f=new FormData(event.currentTarget);void updateGoal(goal.id,"POST",`/care-goals/${goal.id}/observations`,{kind:"QUALITATIVE",outcome:String(f.get("outcome")),note:String(f.get("note")||"").trim()||null});}}>
                      <fieldset><legend>Como foi sua experiência?</legend>
                        <label><input type="radio" name="outcome" value="PRACTICED" required /> Consegui praticar</label>
                        <label><input type="radio" name="outcome" value="DIFFICULT" /> Tive dificuldades</label>
                        <label><input type="radio" name="outcome" value="NOT_TODAY" /> Não consegui hoje</label>
                      </fieldset>
                      <label>Reflexão opcional<textarea name="note" rows={2} maxLength={500}/></label>
                      <Button disabled={busyId!==null} type="submit">Salvar experiência</Button>
                    </form>
                  ) : <form className={withStyles(viewStyles, "patient-home-goal-register")} onSubmit={event=>{event.preventDefault();const f=new FormData(event.currentTarget);void updateGoal(goal.id,"POST",`/care-goals/${goal.id}/observations`,{value:Number(f.get("value"))});}}><label>Registrar valor ({goal.unit})<input name="value" type="number" required min={-1000000} max={1000000} step="any" /></label><Button disabled={busyId!==null} type="submit">Registrar</Button></form>)}
                  {(goal.status === "ACTIVE" || goal.status === "COMPLETED") && (
                    <Button variant="outline" disabled={busyId !== null} onClick={() => void updateGoal(goal.id, "PATCH", `/care-goals/${goal.id}`, { status:"WITHDRAWN", expectedVersion:goal.version })}>Retirar compartilhamento</Button>
                  )}
                </div>
              </details>
            </article>
          );
        })}
      </div>
      )}
    </section>
  );
}
