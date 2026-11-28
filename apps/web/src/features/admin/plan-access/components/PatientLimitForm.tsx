"use client";
import { PlanForm, PlanField, PlanFormActions } from "./PlanForm";
import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "@/lib/api";
import { Button } from "@/shared/ui/Button/Button";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { ReasonFields } from "./ReasonFields";
import { buildReason, isLimitReduction, limitError, MAX_LIMIT, MIN_LIMIT, planAccessErrorMessage, reasonErrors } from "../model/plan-access";
import type { ReasonErrors, ReasonInput } from "../model/plan-access";

export function PatientLimitForm({ psychologistId, effective, activeRelationships, onDone, onFeedback }: {
  psychologistId: string;
  effective: number | null;
  activeRelationships: number;
  onDone: () => void;
  onFeedback: (kind: "success" | "error", message: string) => void;
}) {
  const [limit, setLimit] = useState("");
  const [reason, setReason] = useState<ReasonInput>({ reasonCode: "", justification: "" });
  const [errors, setErrors] = useState<ReasonErrors & { limit?: string }>({});
  const [busy, setBusy] = useState(false);
  const confirmation = useConfirmDialog();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found: ReasonErrors & { limit?: string } = reasonErrors(reason);
    const limitProblem = limitError(limit);
    if (limitProblem) found.limit = limitProblem;
    setErrors(found);
    const body = buildReason(reason);
    if (limitProblem || !body) { onFeedback("error", "Revise os campos destacados."); return; }
    const next = Number(limit);
    if (isLimitReduction(next, effective)) {
      const ok = await confirmation.confirm({
        title: `Reduzir o limite para ${next} pacientes?`,
        description: `Os vínculos existentes não são encerrados${activeRelationships > next ? ` (hoje há ${activeRelationships} vínculos ativos, acima do novo limite)` : ""}; apenas novos vínculos e convites ficam bloqueados enquanto o limite estiver atingido.`,
        confirmLabel: "Reduzir limite",
        destructive: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await api(`/admin/psychologists/${psychologistId}/patient-limit`, "PUT", { limit: next, ...body });
      setLimit(""); setReason({ reasonCode: "", justification: "" }); setErrors({});
      onFeedback("success", `Limite personalizado definido em ${next} pacientes.`);
      onDone();
    } catch (e) {
      onFeedback("error", planAccessErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PlanForm className="plan-form" onSubmit={submit} noValidate aria-label="Definir limite personalizado de pacientes">
      <PlanField className="plan-field plan-field-narrow">
        <label htmlFor="limit-value">Novo limite personalizado</label>
        <input id="limit-value" inputMode="numeric" value={limit} disabled={busy} aria-invalid={Boolean(errors.limit)} aria-describedby={errors.limit ? "limit-value-error" : "limit-value-hint"} onChange={(e) => setLimit(e.target.value)} />
        <p id="limit-value-hint" className="hint">De {MIN_LIMIT} a {MAX_LIMIT} pacientes ativos. Prevalece sobre o limite do plano.</p>
        {errors.limit && <p id="limit-value-error" className="field-error">{errors.limit}</p>}
      </PlanField>
      <ReasonFields idPrefix="limit" value={reason} errors={errors} disabled={busy} onChange={setReason} />
      <PlanFormActions className="plan-form-actions">
        <Button type="submit" disabled={busy}>{busy ? "Salvando…" : "Definir limite"}</Button>
      </PlanFormActions>
      {confirmation.dialog}
    </PlanForm>
  );
}
