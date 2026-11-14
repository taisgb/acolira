"use client";
import { PlanField } from "./PlanForm";
import { GRANT_REASONS, MAX_JUSTIFICATION, MIN_JUSTIFICATION } from "../model/plan-access";
import type { ReasonErrors, ReasonInput } from "../model/plan-access";

/** Motivo predefinido + justificativa obrigatoria (10 a 300), reutilizados por concessao, revogacao e limite. */
export function ReasonFields({ idPrefix, value, errors, disabled, onChange }: {
  idPrefix: string;
  value: ReasonInput;
  errors: ReasonErrors;
  disabled?: boolean;
  onChange: (next: ReasonInput) => void;
}) {
  const length = value.justification.trim().length;
  return (
    <>
      <PlanField className="plan-field">
        <label htmlFor={`${idPrefix}-reason`}>Motivo</label>
        <select
          id={`${idPrefix}-reason`}
          value={value.reasonCode}
          disabled={disabled}
          aria-invalid={Boolean(errors.reasonCode)}
          aria-describedby={errors.reasonCode ? `${idPrefix}-reason-error` : undefined}
          onChange={(event) => onChange({ ...value, reasonCode: event.target.value as ReasonInput["reasonCode"] })}
        >
          <option value="">Selecione o motivo</option>
          {GRANT_REASONS.map((reason) => <option key={reason.code} value={reason.code}>{reason.label}</option>)}
        </select>
        {errors.reasonCode && <p id={`${idPrefix}-reason-error`} className="field-error">{errors.reasonCode}</p>}
      </PlanField>
      <PlanField className="plan-field">
        <label htmlFor={`${idPrefix}-justification`}>Justificativa</label>
        <textarea
          id={`${idPrefix}-justification`}
          rows={3}
          value={value.justification}
          disabled={disabled}
          aria-invalid={Boolean(errors.justification)}
          aria-describedby={`${idPrefix}-justification-hint${errors.justification ? ` ${idPrefix}-justification-error` : ""}`}
          onChange={(event) => onChange({ ...value, justification: event.target.value })}
        />
        <p id={`${idPrefix}-justification-hint`} className="hint">
          Obrigatória, de {MIN_JUSTIFICATION} a {MAX_JUSTIFICATION} caracteres ({length}/{MAX_JUSTIFICATION}). Não inclua e-mail, telefone, documento nem dado clínico.
        </p>
        {errors.justification && <p id={`${idPrefix}-justification-error`} className="field-error">{errors.justification}</p>}
      </PlanField>
    </>
  );
}
