"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { api, ApiError } from "@/lib/api";
import type { ProductFeedbackReveal } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";

const MIN_REASON = 10;
const MAX_REASON = 200;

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
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<ProductFeedbackReveal | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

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

  const trimmed = reason.trim();
  const valid = trimmed.length >= MIN_REASON && trimmed.length <= MAX_REASON;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      setRevealed(await api<ProductFeedbackReveal>(`/admin/feedback/${feedbackId}/reveal`, "POST", { reason: trimmed }));
      setReason("");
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
      dialogRef.current.querySelectorAll<HTMLElement>('button, textarea, [tabindex]:not([tabindex="-1"])'),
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
              Acesso excepcional: o texto pode conter conteúdo clínico. Informe o motivo; o acesso e o motivo ficam
              registrados em auditoria.
            </p>
            <label>
              Motivo do acesso ({MIN_REASON} a {MAX_REASON} caracteres)
              <textarea
                ref={reasonRef}
                value={reason}
                maxLength={MAX_REASON}
                required
                disabled={busy}
                rows={3}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="confirm-dialog-actions">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={!valid || busy}>{busy ? "Abrindo…" : "Ver relato"}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
