"use client";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
import { withStyles } from "@/shared/lib/css-modules";
import { ConfirmDialogHeading, ConfirmDialogActions, ConfirmDialogButton } from "@/shared/hooks/useConfirmDialog";
import dialogStyles from "./PlanActionDialog.module.css";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { ReasonFields } from "./ReasonFields";
import { buildReason, reasonErrors, planAccessErrorMessage } from "../model/plan-access";
import type { ReasonErrors, ReasonInput } from "../model/plan-access";

/** Confirmacao explicita com motivo e justificativa (revogar concessao, remover limite). */
export function PlanActionDialog({ title, children, confirmLabel, onSubmit, onClose }: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onSubmit: (reason: NonNullable<ReturnType<typeof buildReason>>) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReasonInput>({ reasonCode: "", justification: "" });
  const [errors, setErrors] = useState<ReasonErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = reasonErrors(reason);
    setErrors(found);
    const body = buildReason(reason);
    if (!body) return;
    setBusy(true);
    setError("");
    try { await onSubmit(body); } catch (e) { setError(planAccessErrorMessage(e)); setBusy(false); }
  }
  return (
    <Dialog
      alert
      titleId="plan-action-title"
      descriptionId="plan-action-description"
      className={withStyles(dialogStyles, "input-dialog plan-action-dialog")}
      initialFocus="select"
      dismissOnBackdrop={false}
      onDismiss={() => { if (!busy) onClose(); }}
    >
        <ConfirmDialogHeading destructive>
          <h2 id="plan-action-title">{title}</h2>
          <div id="plan-action-description" className={withStyles(dialogStyles, "plan-dialog-copy")}>{children}</div>
        </ConfirmDialogHeading>
        <form onSubmit={submit} noValidate>
          <ReasonFields idPrefix="plan-action" value={reason} errors={errors} disabled={busy} onChange={setReason} />
          <div role="alert" aria-live="assertive">{error && <p className="notice error">{error}</p>}</div>
          <ConfirmDialogActions>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
            <ConfirmDialogButton type="submit" destructive disabled={busy}>{busy ? "Aguarde…" : confirmLabel}</ConfirmDialogButton>
          </ConfirmDialogActions>
        </form>
    </Dialog>
  );
}
