"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ToolComponents.module.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import type { Emotion, ToolSession, ToolStep } from "@/lib/types";
import { bodyRegions, fieldLabel, markerLabel, previewRows, formatAnswer, record, type Values } from "@/features/therapeutic-tools/model/tool-runtime";

export function ToolTimer({ seconds, breathing, disabled = false }: { seconds: number[]; breathing: boolean; disabled?: boolean }) {
  const [duration, setDuration] = useState(seconds[0] ?? 60);
  const [remaining, setRemaining] = useState(duration);
  const [running, setRunning] = useState(false);
  const [natural, setNatural] = useState(false);
  const deadline = useRef(0);
  useEffect(() => {
    if (!running) return;
    const tick = () => { const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)); setRemaining(left); if (!left) setRunning(false); };
    const handle = window.setInterval(tick, 200); return () => window.clearInterval(handle);
  }, [running]);
  const inhale = Math.floor((duration - remaining) / 4) % 2 === 0;
  function toggle() {
    if (running) { setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))); setRunning(false); return; }
    const left = remaining || duration; setRemaining(left); deadline.current = Date.now() + left * 1000; setRunning(true);
  }
  return <section className={withStyles(viewStyles, "activity-timer")} aria-label={breathing ? "Prática de respiração" : "Tempo de observação"}>
    {duration === 0 ? <p>Sem cronômetro. Siga no seu ritmo.</p> : <>
      {breathing && <div className={withStyles(viewStyles, `activity-breath-orb ${running && !natural ? (inhale ? "inhale" : "exhale") : "natural"}`)}><strong>{natural || !running ? "Respire naturalmente" : inhale ? "Inspire suavemente" : "Expire suavemente"}</strong></div>}
      <p className={withStyles(viewStyles, "activity-clock")} aria-label="Tempo restante">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>
      <p role="status">{remaining === 0 ? "Tempo sugerido encerrado. Você pode continuar ou seguir para a próxima etapa." : running ? "Prática em andamento" : "Cronômetro pausado"}</p>
      <div className={withStyles(viewStyles, "row")}>{seconds.length > 1 && <select aria-label="Duração" disabled={disabled || running} value={duration} onChange={e => { const value = Number(e.target.value); setDuration(value); setRemaining(value); }}>{seconds.map(s => <option value={s} key={s}>{s ? `${s} segundos` : "Sem cronômetro"}</option>)}</select>}<Button disabled={disabled} onClick={toggle}>{running ? "Pausar" : remaining ? "Começar / retomar" : "Recomeçar"}</Button><Button variant="outline" disabled={disabled} onClick={() => setRunning(false)}>Interromper prática</Button></div>
    </>}
    {breathing && <label className={withStyles(viewStyles, "checkbox-label")}><input type="checkbox" checked={natural} onChange={e => setNatural(e.target.checked)} />Respirar naturalmente, sem animação ou ritmo sugerido</label>}
    <p className={withStyles(viewStyles, "hint")}>O tempo é orientador. Você pode pausar, pular esta etapa ou encerrar sem concluir.</p>
  </section>;
}

export function ToolPreview({ step, session, values, emotions }: { step: ToolStep; session: ToolSession; values: Values; emotions: Emotion[] }) {
  const rows = previewRows(step, session.definition, values, session.artifactContent);
  const context = { ...session.configuration, ...(session.artifactContent || {}), ...values };
  if (step.type === "transform_preview") return <blockquote className={withStyles(viewStyles, "activity-transformed-thought")}>{String(step.config.prefix || "")}{rows.map(r => String(r.value)).join(" ")}</blockquote>;
  if (!rows.length) return null;
  return <dl className={withStyles(viewStyles, "artifact-fields")} aria-label={step.type === "versioned_card" || step.type === "preview_confirm" ? "Seu lembrete" : "Suas respostas"}>{rows.map(row => <div key={row.key}><dt>{row.label}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{formatAnswer(session.definition.steps.find(s => s.key === row.key)?.config.answer || null, row.value, context, emotions)}</dd></div>)}</dl>;
}

export function BodyMap({ value, config, disabled, onChange }: { value: unknown; config: Values; disabled: boolean; onChange(value: unknown): void }) {
  const views = Array.isArray(config.views) ? config.views.map(String).filter(v => ["front", "back"].includes(v)) : ["front", "back"];
  const [view, setView] = useState(views[0] || "front");
  const selected = Array.isArray(value) ? value.filter(record) : [];
  const regions = bodyRegions.filter(r => view === "back" ? !["torax", "abdomen"].includes(r.id) : r.id !== "costas");
  function toggle(id: string) {
    const existing = selected.find(s => s.bodyRegionId === id && s.view === view);
    if (existing) onChange(selected.filter(s => s.id !== existing.id));
    else if (selected.length < 8) onChange([...selected, { id: crypto.randomUUID(), bodyRegionId: id, view }]);
  }
  return <div className={withStyles(viewStyles, "activity-body-map")}>
    <div className={withStyles(viewStyles, "row")} aria-label="Vista do corpo">{views.map(v => <Button type="button" variant={view === v ? "default" : "outline"} key={v} onClick={() => setView(v)}>{fieldLabel(v)}</Button>)}</div>
    <div className={withStyles(viewStyles, "activity-body-silhouette")}>
      <svg viewBox="0 0 200 360" aria-hidden="true"><circle cx="100" cy="26" r="20" /><path d="M88 45 L88 65 Q56 63 48 100 L27 176 Q25 188 38 190 L64 113 L68 182 Q64 203 77 215 L73 318 L65 339 Q60 349 87 346 L99 239 L101 239 L113 346 Q140 349 135 339 L127 318 L123 215 Q136 203 132 182 L136 113 L162 190 Q175 188 173 176 L152 100 Q144 63 112 65 L112 45 Z" /></svg>
      {regions.map(r => { const checked = selected.some(s => s.bodyRegionId === r.id && s.view === view); const x = view === "back" ? 100 - r.x : r.x; return <button type="button" key={r.id} className={withStyles(viewStyles, "activity-body-region")} style={{ left: `${x}%`, top: `${r.y}%` }} aria-label={`${fieldLabel(r.id)} · ${fieldLabel(view)}`} aria-pressed={checked} disabled={disabled || (!checked && selected.length >= 8)} onClick={() => toggle(r.id)}>{checked ? "●" : "+"}</button>; })}
    </div>
    <fieldset><legend>Seleção por texto — até 8 regiões</legend><div className={withStyles(viewStyles, "activity-body-options")}>{regions.map(r => { const checked = selected.some(s => s.bodyRegionId === r.id && s.view === view); return <label className={withStyles(viewStyles, "checkbox-label")} key={r.id}><input type="checkbox" disabled={disabled || (!checked && selected.length >= 8)} checked={checked} onChange={() => toggle(r.id)} />{fieldLabel(r.id)}</label>; })}</div></fieldset>
    <ul>{selected.map((m, i) => <li key={String(m.id)}>{markerLabel(m, i)} {!disabled && <Button variant="ghost" size="sm" onClick={() => onChange(selected.filter(s => s.id !== m.id))}>Remover</Button>}</li>)}</ul>
  </div>;
}
