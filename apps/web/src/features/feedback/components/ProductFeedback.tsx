"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, ShieldCheck, X } from "lucide-react";
import webPackage from "../../../../package.json";
import { api } from "@/lib/api";
import type { FeedbackCategory, FeedbackCreated, User } from "@/lib/types";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Button } from "@/shared/ui/Button/Button";

const categoryOptions: { value: FeedbackCategory; label: string }[] = [
  { value: "BUG", label: "Encontrei um erro" },
  { value: "CONFUSING", label: "Algo ficou confuso" },
  { value: "SUGGESTION", label: "Tenho uma sugestão" },
  { value: "POSITIVE", label: "Gostei de algo" },
  { value: "OTHER", label: "Outro" },
];

export function ProductFeedback({
  user,
  open,
  onOpenChange,
}: {
  user: Pick<User, "role">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [category, setCategory] = useState<FeedbackCategory>("SUGGESTION");
  const [message, setMessage] = useState("");
  const [contactAllowed, setContactAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<FeedbackCreated | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const eligible = user.role === "PATIENT" || user.role === "PSYCHOLOGIST";

  useEffect(() => {
    if (!open || !eligible) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      previous?.focus();
    };
  }, [open, eligible]);

  const close = useCallback(() => {
    if (busy) return;
    onOpenChange(false);
    setError("");
    setSent(null);
  }, [busy, onOpenChange]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanMessage = message.trim();
    if (cleanMessage.length < 3) {
      setError("Conte um pouco mais para conseguirmos entender seu feedback.");
      textareaRef.current?.focus();
      return;
    }

    setBusy(true);
    setError("");
    try {
      const route = window.location.pathname;
      const result = await api<FeedbackCreated>("/feedback", "POST", {
        category,
        message: cleanMessage,
        route,
        clientVersion: `web-${webPackage.version}`,
        contactAllowed,
      });
      setSent(result);
      setMessage("");
      setCategory("SUGGESTION");
      setContactAllowed(false);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  // Gerencia o teclado enquanto o modal está aberto, sem atribuir eventos
  // ao elemento semântico role="dialog" (jsx-a11y).
  useEffect(() => {
    if (!open || !eligible) return;

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((item) => !item.hasAttribute("disabled"));
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      // Se o foco estiver fora do modal, traga-o de volta para o diálogo.
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, eligible, close]);

  if (!eligible || !open) return null;

  return (
    <div
      className="dialog-backdrop feedback-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) close();
      }}
    >
      <div
        ref={dialogRef}
        className="feedback-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-dialog-title"
        aria-describedby={sent ? undefined : "feedback-dialog-description"}
      >
        <div className="feedback-dialog-heading">
          <div>
            <span className="eyebrow">PROGRAMA BETA</span>
            <h2 id="feedback-dialog-title">Conte como foi sua experiência</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="feedback-close"
            aria-label="Fechar feedback"
            onClick={close}
            disabled={busy}
          >
            <X aria-hidden="true" />
          </Button>
        </div>

        {sent ? (
          <div className="feedback-success" role="status">
            <span className="feedback-success-icon">
              <CheckCircle2 aria-hidden="true" />
            </span>
            <h3>Feedback recebido</h3>
            <p>Obrigada por ajudar a melhorar o Acolira durante o beta.</p>
            <Button type="button" onClick={close}>
              Fechar
            </Button>
          </div>
        ) : (
          <form className="feedback-form" onSubmit={submit}>
            <p id="feedback-dialog-description" className="feedback-intro">
              Encontrou algo confuso, um erro ou tem uma sugestão? Seu retorno ajuda a ajustar a experiência antes das próximas etapas do produto.
            </p>

            <label>
              Tipo de feedback
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as FeedbackCategory)}
                disabled={busy}
              >
                {categoryOptions.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              O que você gostaria de contar?
              <textarea
                ref={textareaRef}
                value={message}
                minLength={3}
                maxLength={3000}
                required
                disabled={busy}
                placeholder="Conte o que aconteceu ou o que você gostaria de melhorar."
                onChange={(event) => setMessage(event.target.value)}
              />
              <span className="feedback-character-count" aria-live="polite">
                {message.length}/3000
              </span>
            </label>

            <div className="feedback-privacy-note">
              <ShieldCheck aria-hidden="true" />
              <p>
                Não inclua informações clínicas ou dados de outras pessoas neste relato. Evite nomes de pacientes, conteúdo de sessões e registros emocionais.
              </p>
            </div>

            <div className="feedback-contact-option">
              <span>
                <strong>Podemos entrar em contato?</strong>
                <small>Autorize apenas se quiser conversar sobre este feedback.</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={contactAllowed}
                aria-label="Autorizar contato sobre este feedback"
                className={`preference-switch ${contactAllowed ? "is-on" : ""}`}
                onClick={() => setContactAllowed((value) => !value)}
                disabled={busy}
              >
                <span aria-hidden="true" />
              </button>
            </div>

            {error && <Message error>{error}</Message>}

            <div className="feedback-dialog-actions">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy || message.trim().length < 3}>
                {busy ? "Enviando…" : "Enviar feedback"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
