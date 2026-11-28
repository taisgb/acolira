"use client";
import { PlanForm, PlanField, PlanFormDates, PlanFormActions } from "./PlanForm";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api } from "@/lib/api";
import { Button } from "@/shared/ui/Button/Button";
import { ReasonFields } from "./ReasonFields";
import { buildGrantRequest, DEFAULT_GRANT_DAYS, MAX_GRANT_DAYS, planAccessErrorMessage, toLocalInput } from "../model/plan-access";
import type { AdminPlan, GrantFormErrors, ReasonInput } from "../model/plan-access";

const DAY = 86_400_000;

export function GrantForm({ psychologistId, plans, onDone, onFeedback }: {
  psychologistId: string;
  plans: AdminPlan[];
  onDone: () => void;
  onFeedback: (kind: "success" | "error", message: string) => void;
}) {
  const initial = useMemo(() => { const now = new Date(); return { start: toLocalInput(now), end: toLocalInput(new Date(now.getTime() + DEFAULT_GRANT_DAYS * DAY)) }; }, []);
  const [planId, setPlanId] = useState("");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [reason, setReason] = useState<ReasonInput>({ reasonCode: "", justification: "" });
  const [errors, setErrors] = useState<GrantFormErrors>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    // Valores intocados seguem o padrao do backend (agora, +30 dias), evitando inicio defasado.
    const result = buildGrantRequest({
      planId, ...reason,
      startsAt: start === initial.start ? null : start,
      endsAt: end === initial.end ? null : end,
    });
    if (!result.ok) { setErrors(result.errors); onFeedback("error", "Revise os campos destacados."); return; }
    setErrors({});
    setBusy(true);
    try {
      await api(`/admin/psychologists/${psychologistId}/plan-grants`, "POST", result.body);
      setPlanId(""); setReason({ reasonCode: "", justification: "" }); setStart(initial.start); setEnd(initial.end);
      onFeedback("success", "Concessão criada. O acesso efetivo foi atualizado.");
      onDone();
    } catch (e) {
      onFeedback("error", planAccessErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PlanForm className="plan-form" onSubmit={submit} noValidate aria-label="Nova concessão de plano">
      <PlanField className="plan-field">
        <label htmlFor="grant-plan">Plano</label>
        <select id="grant-plan" value={planId} disabled={busy} aria-invalid={Boolean(errors.planId)} aria-describedby={errors.planId ? "grant-plan-error" : undefined} onChange={(e) => setPlanId(e.target.value)}>
          <option value="">Selecione o plano</option>
          {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — até {plan.patient_limit} pacientes</option>)}
        </select>
        {errors.planId && <p id="grant-plan-error" className="field-error">{errors.planId}</p>}
      </PlanField>
      <PlanFormDates className="plan-form-dates">
        <PlanField className="plan-field">
          <label htmlFor="grant-start">Início</label>
          <input id="grant-start" type="datetime-local" value={start} disabled={busy} aria-invalid={Boolean(errors.startsAt)} aria-describedby={errors.startsAt ? "grant-start-error" : "grant-start-hint"} onChange={(e) => setStart(e.target.value)} />
          <p id="grant-start-hint" className="hint">Padrão: agora. Pode ser agendado em até 30 dias.</p>
          {errors.startsAt && <p id="grant-start-error" className="field-error">{errors.startsAt}</p>}
        </PlanField>
        <PlanField className="plan-field">
          <label htmlFor="grant-end">Fim</label>
          <input id="grant-end" type="datetime-local" value={end} disabled={busy} aria-invalid={Boolean(errors.endsAt)} aria-describedby={errors.endsAt ? "grant-end-error" : "grant-end-hint"} onChange={(e) => setEnd(e.target.value)} />
          <p id="grant-end-hint" className="hint">Padrão: {DEFAULT_GRANT_DAYS} dias. Máximo de {MAX_GRANT_DAYS} dias por operação.</p>
          {errors.endsAt && <p id="grant-end-error" className="field-error">{errors.endsAt}</p>}
        </PlanField>
      </PlanFormDates>
      <ReasonFields idPrefix="grant" value={reason} errors={errors} disabled={busy} onChange={setReason} />
      <PlanFormActions className="plan-form-actions">
        <Button type="submit" disabled={busy}>{busy ? "Criando…" : "Criar concessão"}</Button>
      </PlanFormActions>
    </PlanForm>
  );
}
