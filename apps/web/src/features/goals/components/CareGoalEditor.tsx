"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./CareGoalEditor.module.css";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, ChartNoAxesColumnIncreasing, Check, Heart, Info, MessageCircle, Target } from "lucide-react";
import { GOAL_VISUALS, GoalVisualIcon } from "@/features/goals/model/goal-visuals";
import type { CareGoal } from "@/lib/types";
import { api } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";

export function CareGoalEditor({patientId,goal,onCancel,onSaved}:{patientId:string;goal:CareGoal|null;onCancel():void;onSaved():void}) {
  const [step,setStep]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const saving=useRef(false),heading=useRef<HTMLHeadingElement>(null);
  const [draft,setDraft]=useState({title:goal?.title??"",measurement:goal?.measurement??"",guidance:goal?.guidance??"",visual:goal?.visual??"MEDITATION",trackingType:goal?.trackingType??(goal?"QUANTITATIVE":"FREQUENCY"),frequencyTarget:String(goal?.frequencyTarget??3),unit:goal?.unit??"",baseline:goal?.baseline?.toString()??"",target:goal?.target?.toString()??"",startDate:goal?.startDate??"",reviewDate:goal?.reviewDate??""});
  const locked=goal?.status==="ACTIVE";
  const set=(key:keyof typeof draft,value:string)=>setDraft(current=>({...current,[key]:value}));
  useEffect(()=>{heading.current?.focus();},[step]);
  function validate() {
    if(draft.title.trim().length<2 || draft.measurement.trim().length<2)return "Preencha o título e o objetivo com pelo menos 2 caracteres.";
    if(step>1 && draft.trackingType==="QUANTITATIVE") {
      if(!draft.unit.trim())return "Informe a unidade de medida.";
      for(const value of [draft.baseline,draft.target])if(value!=="" && (!Number.isFinite(Number(value)) || Math.abs(Number(value))>1000000))return "Informe valores numéricos entre -1.000.000 e 1.000.000.";
    }
    if(step>1 && draft.trackingType==="FREQUENCY" && (!Number.isInteger(Number(draft.frequencyTarget)) || Number(draft.frequencyTarget)<1 || Number(draft.frequencyTarget)>7))return "Escolha de 1 a 7 dias na semana.";
    if(step>1 && draft.startDate && draft.reviewDate && draft.reviewDate<draft.startDate)return "A revisão deve ocorrer na data de início ou depois dela.";
    return "";
  }
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();if(saving.current)return;
    const problem=validate();setError(problem);if(problem)return;
    if(step<3){setStep(step+1);return;}
    saving.current=true;setBusy(true);
    try {
      const nonNumeric=draft.trackingType!=="QUANTITATIVE";
      const body={...draft,title:draft.title.trim(),measurement:draft.measurement.trim(),guidance:draft.guidance.trim(),unit:nonNumeric?"":draft.unit.trim(),baseline:nonNumeric||draft.baseline===""?null:Number(draft.baseline),target:nonNumeric||draft.target===""?null:Number(draft.target),frequencyTarget:draft.trackingType==="FREQUENCY"?Number(draft.frequencyTarget):null,startDate:draft.startDate||null,reviewDate:draft.reviewDate||null,...(goal?{expectedVersion:goal.version}:{})};
      await api(`/psychologist/patients/${patientId}/goals${goal?`/${goal.id}`:""}`,goal?"PATCH":"POST",body);
      onSaved();
    }catch(e){setError(ErrorText(e));}finally{saving.current=false;setBusy(false);}
  }
  return <form className={withStyles(viewStyles, "goal-editor")} onSubmit={event=>void submit(event)}>
    <header className={withStyles(viewStyles, "goal-editor-header")}><h2 ref={heading} tabIndex={-1}>{goal?"Editar meta":"Nova meta"}</h2><button type="button" className={withStyles(viewStyles, "goal-editor-cancel")} disabled={busy} onClick={onCancel}>Cancelar</button></header>
    <ol className={withStyles(viewStyles, "goal-editor-steps")} aria-label="Etapas da meta">{["Detalhes","Acompanhamento","Revisão"].map((label,i)=><li key={label} aria-current={step===i+1?"step":undefined} className={withStyles(viewStyles, step===i+1?"is-current":"")}><span>{step>i+1?<Check size={18}/>:i+1}</span>{label}</li>)}</ol>
    <fieldset disabled={busy} className={withStyles(viewStyles, "goal-editor-fields")}>
    {step===1 && <section className={withStyles(viewStyles, "goal-editor-card")}>
      <div className={withStyles(viewStyles, "goal-editor-heading")}><span><Target/></span><div><h3>1. Detalhes da meta</h3><p>Defina o objetivo e as orientações para o paciente.</p></div></div>
      <label>Título da meta<input autoComplete="off" required minLength={2} maxLength={80} value={draft.title} onChange={e=>set("title",e.target.value)}/><small>{draft.title.length}/80</small></label>
      <label>Objetivo<textarea required readOnly={locked} minLength={2} maxLength={300} rows={3} value={draft.measurement} onChange={e=>set("measurement",e.target.value)}/><small>{draft.measurement.length}/300</small></label>
      <p className={withStyles(viewStyles, "goal-editor-help")}>Descreva de forma clara e objetiva o que será trabalhado.</p>
      <label>Orientações para o paciente (opcional)<textarea maxLength={500} rows={4} value={draft.guidance} onChange={e=>set("guidance",e.target.value)}/><small>{draft.guidance.length}/500</small></label>
      <p className={withStyles(viewStyles, "goal-editor-help")}>Inclua sugestões e orientações práticas que ajudem o paciente.</p>
      <fieldset className={withStyles(viewStyles, "goal-editor-icons")}><legend>Ícone da meta</legend>{GOAL_VISUALS.map(({id,label,Icon,color,background})=><button key={id} type="button" aria-label={label} aria-pressed={draft.visual===id} onClick={()=>set("visual",id)} style={{color,background}}><Icon size={28} aria-hidden="true"/></button>)}</fieldset>
      {locked && <p className={withStyles(viewStyles, "goal-editor-notice")}><Info size={20}/>O objetivo e a forma de acompanhamento são preservados após o aceite. Para mudar o que será medido, proponha uma nova meta.</p>}
    </section>}
    {step===2 && <>
      <section className={withStyles(viewStyles, "goal-editor-card")}><div className={withStyles(viewStyles, "goal-editor-heading")}><span><ChartNoAxesColumnIncreasing/></span><div><h3>2. Tipo de acompanhamento</h3><p>Escolha como o paciente registrará suas experiências.</p></div></div>
      <div className={withStyles(viewStyles, "goal-editor-modes")}>{([
        {id:"FREQUENCY",title:"Frequência",desc:"Check-in em dias da semana.",Icon:CalendarDays},
        {id:"ACTION",title:"Ação pontual",desc:"Uma ação que pode ser concluída.",Icon:Check},
        {id:"BEHAVIORAL",title:"Comportamental",desc:"Tentativas e oportunidades, sem cobrança.",Icon:Heart},
        {id:"QUANTITATIVE",title:"Tempo ou quantidade",desc:"Registrar minutos, páginas ou outra medida.",Icon:ChartNoAxesColumnIncreasing},
        {id:"QUALITATIVE",title:"Reflexão livre",desc:"Registrar experiências sem números.",Icon:MessageCircle},
      ] as const).map(({id,title,desc,Icon})=><label key={id} className={withStyles(viewStyles, draft.trackingType===id?"is-selected":"")}><Icon/><span><strong>{title}</strong><p>{desc}</p></span><input type="radio" name="trackingType" disabled={locked} checked={draft.trackingType===id} onChange={()=>set("trackingType",id)}/></label>)}</div>
      {draft.trackingType==="FREQUENCY" && <div className={withStyles(viewStyles, "goal-editor-frequency")}><p>Quantos dias diferentes por semana serão acompanhados?</p><div className={withStyles(viewStyles, "goal-editor-frequency-options")}>{[1,2,3,4,5,6,7].map(n=><button type="button" key={n} disabled={locked} aria-pressed={Number(draft.frequencyTarget)===n} onClick={()=>set("frequencyTarget",String(n))}>{n}</button>)}</div><small>Cada dia conta no máximo uma vez, mediante check-in do paciente.</small></div>}
      {draft.trackingType==="QUANTITATIVE" && <div className={withStyles(viewStyles, "goal-editor-grid")}><label>Unidade de medida<input required readOnly={locked} maxLength={40} value={draft.unit} onChange={e=>set("unit",e.target.value)} placeholder="Ex.: minutos"/></label>{([['baseline','Referência inicial'],['target','Meta combinada']] as const).map(([key,label])=><label key={key}>{label} (opcional)<input type="number" step="any" min={-1000000} max={1000000} readOnly={locked} value={draft[key]} onChange={e=>set(key,e.target.value)}/></label>)}</div>}
      </section>
      <section className={withStyles(viewStyles, "goal-editor-card")}><div className={withStyles(viewStyles, "goal-editor-heading")}><span><CalendarDays/></span><div><h3>Período (opcional)</h3><p>Defina um período para esta meta.</p></div></div><div className={withStyles(viewStyles, "goal-editor-grid")}><label>Data de início<input type="date" value={draft.startDate} onChange={e=>set("startDate",e.target.value)}/></label><label>Data prevista para revisão<input type="date" min={draft.startDate||undefined} value={draft.reviewDate} onChange={e=>set("reviewDate",e.target.value)}/></label></div><p className={withStyles(viewStyles, "goal-editor-notice")}><Info size={20}/>A revisão é apenas uma referência. Você poderá ajustar ou concluir a meta a qualquer momento.</p></section>
    </>}
    {step===3 && <section className={withStyles(viewStyles, "goal-editor-card")}><div className={withStyles(viewStyles, "goal-editor-heading")}><span><Check/></span><div><h3>3. Revisão</h3><p>Confira as informações antes de salvar.</p></div></div><h3>{draft.title}</h3><p className={withStyles(viewStyles, "goal-editor-copy")}>{draft.measurement}</p>{draft.guidance && <div><strong>Orientações</strong><p className={withStyles(viewStyles, "goal-editor-copy")}>{draft.guidance}</p></div>}<p>{draft.trackingType==="FREQUENCY"?`Frequência · ${draft.frequencyTarget} dias por semana`:draft.trackingType==="ACTION"?"Ação pontual · check-in":draft.trackingType==="BEHAVIORAL"?"Prática comportamental · check-in":draft.trackingType==="QUALITATIVE"?"Acompanhamento qualitativo, sem pontuação.":`Acompanhamento quantitativo · ${draft.unit} · Referência: ${draft.baseline||"—"} · Meta: ${draft.target||"—"}`}</p><div style={{display:"flex",alignItems:"center",gap:10,marginTop:10}}><GoalVisualIcon visual={draft.visual} badgeSize={40}/><span>Ícone da meta</span></div><p>Início: {draft.startDate?draft.startDate.split("-").reverse().join("/"):"Não definido"} · Revisão: {draft.reviewDate?draft.reviewDate.split("-").reverse().join("/"):"Não definida"}</p><p className={withStyles(viewStyles, "goal-editor-notice")}><Info size={20}/>{goal?"A edição preserva o histórico de registros e o estado de compartilhamento da meta.":"O paciente precisará aceitar a proposta antes de compartilhar registros."}</p></section>}
    </fieldset>
    {error && <Message error>{error}</Message>}
    <footer className={withStyles(viewStyles, "goal-editor-footer")}>{step>1 && <button type="button" disabled={busy} onClick={()=>{setError("");setStep(step-1);}}><ArrowLeft size={18}/>Voltar</button>}<button type="submit" className={withStyles(viewStyles, "goal-editor-next")} disabled={busy}>{busy?"Salvando…":step===3?(goal?"Salvar alterações":"Propor meta"):"Próximo"}<ArrowRight size={19}/></button></footer>
  </form>;
}
