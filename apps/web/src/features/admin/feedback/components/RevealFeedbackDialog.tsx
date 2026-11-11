"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { api, ApiError } from "@/lib/api";
import type { ProductFeedbackReveal } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";

import { buildRevealRequest, MAX_JUSTIFICATION, MIN_JUSTIFICATION, REVEAL_REASONS } from "../reveal-reasons";
import type { RevealReasonCode } from "../reveal-reasons";

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Limite de revelações atingido. Aguarde um minuto antes de tentar novamente.";
    if (error.status === 401 || error.status === 403)
      return "Acesso negado. A revelação exige sessão de administrador com verificação em duas etapas válida.";
    if (error.status === 404) return "Este retorno não está mais disponível.";
  }
  return "Não foi possível abrir o relato agora. Tente novamente.";
}

/**
 * Exceptional, audited access to a feedback free text. The revealed text lives only in this
 * component's state: it is never cached, persisted or lifted to the list, and vanishes on close.
 */
export function RevealFeedbackDialog({ feedbackId, onClose }: { feedbackId: string; onClose: () => void }) {
  const [reasonCode, setReasonCode] = useState<RevealReasonCode | "">("");
  const [justification, setJustification] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<ProductFeedbackReveal | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const reasonRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    reasonRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  const request = buildRevealRequest(reasonCode, justification);
  const justificationRequired = reasonCode === "OTHER";
  const justificationText = justification.trim();
  const justificationInvalid =
    justificationText.length > 0 && (justificationText.length < MIN_JUSTIFICATION || justificationText.length > MAX_JUSTIFICATION);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!request || busy) return;
    setBusy(true);
    setError("");
    try {
      setRevealed(await api<ProductFeedbackReveal>(`/admin/feedback/${feedbackId}/reveal`, "POST", request));
      setJustification("");
      setReasonCode("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>('button, select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((item) => !item.hasAttribute("disabled"));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onKeyDown={onKeyDown}>
      <div
        ref={dialogRef}
        className="confirm-dialog input-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-feedback-title"
        aria-describedby="reveal-feedback-description"
      >
        <h2 id="reveal-feedback-title">Ver relato</h2>
        {revealed ? (
          <>
            <p id="reveal-feedback-description">
              Este texto pode conter informações sensíveis. Ele não é guardado nesta tela e desaparece ao fechar.
            </p>
            <p className="admin-feedback-message" data-testid="revealed-feedback">{revealed.message}</p>
            <p>
              <strong>Usuário:</strong> {revealed.userId}
            </p>
            <div className="confirm-dialog-actions">
              <Button type="button" onClick={onClose}>Fechar</Button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <p id="reveal-feedback-description">
              Acesso excepcional: o texto pode conter conteúdo clínico. Escolha o motivo; o acesso, o motivo e a
              justificativa ficam registrados em auditoria.
            </p>
            <label>
              Motivo do acesso
              <select
                ref={reasonRef}
                value={reasonCode}
                required
                disabled={busy}
                onChange={(event) => setReasonCode(event.target.value as RevealReasonCode | "")}
              >
                <option value="">Selecione um motivo</option>
                {REVEAL_REASONS.map((reason) => (
                  <option key={reason.code} value={reason.code}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {justificationRequired
                ? `Justificativa (obrigatória, ${MIN_JUSTIFICATION} a ${MAX_JUSTIFICATION} caracteres)`
                : `Justificativa (opcional, ${MIN_JUSTIFICATION} a ${MAX_JUSTIFICATION} caracteres)`}
              <textarea
                value={justification}
                maxLength={MAX_JUSTIFICATION}
                required={justificationRequired}
                aria-invalid={justificationInvalid || undefined}
                disabled={busy}
                rows={3}
                onChange={(event) => setJustification(event.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="confirm-dialog-actions">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={!request || busy}>{busy ? "Abrindo…" : "Ver relato"}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
