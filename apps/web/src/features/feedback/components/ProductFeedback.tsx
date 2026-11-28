"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProductFeedback.module.css";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, ShieldCheck, X } from "lucide-react";
import webPackage from "../../../../package.json";
import { api } from "@/lib/api";
import type { FeedbackCategory, FeedbackCreated, User } from "@/lib/types";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const eligible = user.role === "PATIENT" || user.role === "PSYCHOLOGIST";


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


  if (!eligible || !open) return null;

  return (
    <Dialog customSurface titleId="feedback-dialog-title" descriptionId={sent ? undefined : "feedback-dialog-description"} className={withStyles(viewStyles, "feedback-dialog")} initialFocus="textarea" onDismiss={close}>
        <div className={withStyles(viewStyles, "feedback-dialog-heading")}>
          <div>
            <span className={withStyles(viewStyles, "eyebrow")}>PROGRAMA BETA</span>
            <h2 id="feedback-dialog-title">Conte como foi sua experiência</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={withStyles(viewStyles, "feedback-close")}
            aria-label="Fechar feedback"
            onClick={close}
            disabled={busy}
          >
            <X aria-hidden="true" />
          </Button>
        </div>

        {sent ? (
          <div className={withStyles(viewStyles, "feedback-success")} role="status">
            <span className={withStyles(viewStyles, "feedback-success-icon")}>
              <CheckCircle2 aria-hidden="true" />
            </span>
            <h3>Feedback recebido</h3>
            <p>Obrigada por ajudar a melhorar o Acolira durante o beta.</p>
            <Button type="button" onClick={close}>
              Fechar
            </Button>
          </div>
        ) : (
          <form className={withStyles(viewStyles, "feedback-form")} onSubmit={submit}>
            <p id="feedback-dialog-description" className={withStyles(viewStyles, "feedback-intro")}>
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
              <span className={withStyles(viewStyles, "feedback-character-count")} aria-live="polite">
                {message.length}/3000
              </span>
            </label>

            <div className={withStyles(viewStyles, "feedback-privacy-note")}>
              <ShieldCheck aria-hidden="true" />
              <p>
                Não inclua informações clínicas ou dados de outras pessoas neste relato. Evite nomes de pacientes, conteúdo de sessões e registros emocionais.
              </p>
            </div>

            <div className={withStyles(viewStyles, "feedback-contact-option")}>
              <span>
                <strong>Podemos entrar em contato?</strong>
                <small>Autorize apenas se quiser conversar sobre este feedback.</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={contactAllowed}
                aria-label="Autorizar contato sobre este feedback"
                className={withStyles(viewStyles, `preference-switch ${contactAllowed ? "is-on" : ""}`)}
                onClick={() => setContactAllowed((value) => !value)}
                disabled={busy}
              >
                <span aria-hidden="true" />
              </button>
            </div>

            {error && <Message error>{error}</Message>}

            <div className={withStyles(viewStyles, "feedback-dialog-actions")}>
              <Button type="button" variant="outline" onClick={close} disabled={busy}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy || message.trim().length < 3}>
                {busy ? "Enviando…" : "Enviar feedback"}
              </Button>
            </div>
          </form>
        )}
    </Dialog>
  );
}
