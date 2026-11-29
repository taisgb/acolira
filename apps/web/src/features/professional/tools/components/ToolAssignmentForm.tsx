"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ToolAssignmentForm.module.css";
import { useState, type FormEvent } from "react";
import { fieldLabel, validValue } from "@/features/therapeutic-tools/model/tool-runtime";
import { api } from "@/lib/api";
import type { Patient, ToolCatalogItem } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { FieldEditor } from "@/features/therapeutic-tools/components/FieldEditor";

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
      <p className={withStyles(viewStyles, "hint")}>A atividade ficará disponível apenas ao paciente selecionado e dentro do vínculo autorizado.</p>
      {error && <Message error>{error}</Message>}
      <Resource {...patients} loadingVariant="list">
        <form className={withStyles(viewStyles, "stack assignment-create-form")} onSubmit={submit}>
          {fixedPatientId ? <p className={withStyles(viewStyles, "patient-tool-locked-recipient")} role="status">Esta indicação será vinculada automaticamente ao paciente desta ficha.</p> : <label>Paciente<select value={patientId} onChange={(e) => setPatientId(e.target.value)} required><option value="">Selecione</option>{patients.data?.map((p) => <option value={p.id} key={p.id}>{p.displayName}</option>)}</select></label>}
          {tool.definition.assignmentFields.map((f) => (
            <fieldset key={f.key}><legend>{fieldLabel(f.key)}{f.required ? " *" : ""}</legend><FieldEditor field={f.field} value={configuration[f.key]} context={configuration} ariaLabel={fieldLabel(f.key)} onChange={(value) => setConfiguration((old) => ({ ...old, [f.key]: value }))} /></fieldset>
          ))}
          <label>{tool.definition.rules.firstAssignmentInstruction ? "Orientação (obrigatória na primeira indicação)" : "Orientação opcional"}<textarea name="customInstruction" maxLength={500} placeholder="Uma orientação breve para o paciente." /></label>
          <div className={withStyles(viewStyles, "grid-two")}>
            <label>Disponível a partir de<input type="datetime-local" name="availableFrom" /></label>
            <label>Disponível até<input type="datetime-local" name="availableUntil" /></label>
          </div>
          <label className={withStyles(viewStyles, "checkbox-label")}><input type="checkbox" name="allowReuse" defaultChecked /> Permitir nova execução após concluir</label>
          <div className={withStyles(viewStyles, "row")}><Button disabled={busy}>Confirmar indicação</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(false)}>Cancelar</Button></div>
        </form>
      </Resource>
    </Card>
  );
}
