"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./EmotionExplanation.module.css";
import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, ChevronRight, Lightbulb, X } from "lucide-react";
import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import type { PsychoeducationEntry } from "@/features/emotions/model/psychoeducation";

/** Informational only: choosing an emotion and advancing the record remain separate actions. */
export function EmotionExplanation({
  definition,
  faceCode,
}: {
  definition: PsychoeducationEntry | undefined;
  faceCode?: string;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const palette = emotionColors(faceCode ?? "TRANQUILITY");

  useEffect(() => {
    if (!open) return;

    const originalOverflow = document.body.style.overflow;

    // Captura a referência atual para uso seguro no cleanup.
    const trigger = triggerRef.current;
    const dialog = dialogRef.current;

    document.body.style.overflow = "hidden";

    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        ) ?? []
      );

    dialog
      ?.querySelector<HTMLButtonElement>(".emotion-detail-close")
      ?.focus();

    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const available = focusable();

      if (!available.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = available[0]!;
      const last = available[available.length - 1]!;

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", keydown);

    return () => {
      document.removeEventListener("keydown", keydown);
      document.body.style.overflow = originalOverflow;

      // Restaura o foco usando a referência capturada.
      trigger?.focus();
    };
  }, [open]);

  if (!definition) return null;

  return (
    <>
      <section
        className={withStyles(viewStyles, "emotion-preview")}
        aria-label={`Sobre ${definition.name}`}
      >
        <span
          className={withStyles(viewStyles, "emotion-preview-face")}
          style={{
            backgroundColor: palette.background,
            color: palette.foreground,
          }}
        >
          <EmotionFace
            code={faceCode ?? "TRANQUILITY"}
            size={52}
          />
        </span>

        <div className={withStyles(viewStyles, "emotion-preview-copy")}>
          <div className={withStyles(viewStyles, "emotion-preview-top")}>
            <strong>{definition.name}</strong>

            <button
              ref={triggerRef}
              type="button"
              className={withStyles(viewStyles, "emotion-preview-link")}
              onClick={() => setOpen(true)}
            >
              Entender melhor
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>

          <p>{definition.shortDescription}</p>
        </div>
      </section>

      {open && (
        <div className={withStyles(viewStyles, "emotion-detail-overlay")}>
          <button
            type="button"
            className={withStyles(viewStyles, "emotion-detail-backdrop")}
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />

          <div
            ref={dialogRef}
            className={withStyles(viewStyles, "emotion-detail-dialog")}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
          >
            <div
              className={withStyles(viewStyles, "emotion-detail-handle")}
              aria-hidden="true"
            />

            <button
              type="button"
              className={withStyles(viewStyles, "emotion-detail-close")}
              aria-label="Fechar explicação"
              onClick={() => setOpen(false)}
            >
              <X size={21} />
            </button>

            <div className={withStyles(viewStyles, "emotion-detail-content")}>
              <header className={withStyles(viewStyles, "emotion-detail-heading")}>
                <span
                  className={withStyles(viewStyles, "emotion-detail-face")}
                  style={{
                    backgroundColor: palette.background,
                    color: palette.foreground,
                  }}
                >
                  <EmotionFace
                    code={faceCode ?? "TRANQUILITY"}
                    size={72}
                  />
                </span>

                <div>
                  <h2 id={titleId}>{definition.name}</h2>
                  <span className={withStyles(viewStyles, "emotion-detail-kicker")}>
                    Entenda o que você pode estar sentindo
                  </span>
                </div>
              </header>

              <p className={withStyles(viewStyles, "emotion-detail-description")}>
                {definition.expandedDescription ||
                  definition.shortDescription}
              </p>

              <section className={withStyles(viewStyles, "emotion-detail-section")}>
                <h3>
                  <BookOpen size={20} aria-hidden="true" />
                  Por exemplo
                </h3>

                <p>{definition.everydayExample}</p>
              </section>

              <section className={withStyles(viewStyles, "emotion-detail-section")}>
                <h3>
                  <Lightbulb size={20} aria-hidden="true" />
                  Para refletir
                </h3>

                <p>{definition.reflectionPrompt}</p>
              </section>

              {definition.differentiation && (
                <p className={withStyles(viewStyles, "emotion-detail-distinction")}>
                  {definition.differentiation}
                </p>
              )}

              <p className={withStyles(viewStyles, "emotion-detail-notice")}>
                Essas explicações são gerais e não representam
                um diagnóstico.
              </p>
            </div>

            <div className={withStyles(viewStyles, "emotion-detail-actions")}>
              <button
                type="button"
                className={withStyles(viewStyles, "emotion-detail-confirm")}
                onClick={() => setOpen(false)}
              >
                Usar esta emoção
              </button>

              <button
                type="button"
                className={withStyles(viewStyles, "emotion-detail-dismiss")}
                onClick={() => setOpen(false)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
