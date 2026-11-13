"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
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
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("select")?.focus();
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);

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
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !busy) { event.preventDefault(); onClose(); return; }
    if (event.key !== "Tab" || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>("button, select, textarea, input")).filter((el) => !el.hasAttribute("disabled"));
    if (!items.length) return;
    const first = items[0]!, last = items[items.length - 1]!;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  return (
    <div className="dialog-backdrop" role="presentation" onKeyDown={keys}>
      <div ref={ref} className="confirm-dialog input-dialog plan-action-dialog" role="alertdialog" aria-modal="true" aria-labelledby="plan-action-title" aria-describedby="plan-action-description">
        <div className="confirm-dialog-heading is-destructive">
          <span className="confirm-dialog-icon" aria-hidden="true"><AlertTriangle size={20} /></span>
          <div>
            <h2 id="plan-action-title">{title}</h2>
            <div id="plan-action-description" className="plan-dialog-copy">{children}</div>
          </div>
        </div>
        <form onSubmit={submit} noValidate>
          <ReasonFields idPrefix="plan-action" value={reason} errors={errors} disabled={busy} onChange={setReason} />
          <div role="alert" aria-live="assertive">{error && <p className="notice error">{error}</p>}</div>
          <div className="confirm-dialog-actions">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="button-destructive" disabled={busy}>{busy ? "Aguarde…" : confirmLabel}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
