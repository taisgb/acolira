"use client";

import { useEffect, useRef, type FormEventHandler, type ReactNode } from "react";
import { withStyles } from "@/shared/lib/css-modules";
import styles from "./Dialog.module.css";

type Props = {
  children: ReactNode;
  titleId: string;
  descriptionId?: string;
  alert?: boolean;
  className?: string;
  customSurface?: boolean;
  dismissOnBackdrop?: boolean;
  initialFocus?: string;
  onDismiss: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
};

/** Common focus, scroll and backdrop lifecycle; promises and fields belong to consumers. */
export function Dialog({ children, titleId, descriptionId, alert = false, className = "", customSurface = false, dismissOnBackdrop = true, initialFocus = "button", onDismiss, onSubmit }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const content = root.current?.querySelector<HTMLElement>('[role$="dialog"]');
    (content?.querySelector<HTMLElement>(initialFocus) ?? content)?.focus();
    return () => {
      document.body.style.overflow = overflow;
      // Restore before a Strict Mode effect replay captures the active element again.
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [initialFocus]);
  const contentProps = {
    className: withStyles(styles, `${customSurface ? "customSurface" : "confirm-dialog"} ${className}`),
    role: alert ? "alertdialog" : "dialog",
    "aria-modal": true as const,
    "aria-labelledby": titleId,
    "aria-describedby": descriptionId,
    tabIndex: -1,
  };
  return (
    <div ref={root} className={styles.backdrop} role="presentation" onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); dismiss.current(); return; }
      if (event.key !== "Tab") return;
      const items = Array.from(root.current?.querySelectorAll<HTMLElement>('[role$="dialog"] button:not([disabled]), [role$="dialog"] input:not([disabled]), [role$="dialog"] select:not([disabled]), [role$="dialog"] textarea:not([disabled]), [role$="dialog"] a[href], [role$="dialog"] [tabindex]:not([tabindex="-1"])') ?? []).filter(item => item.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <button type="button" className={styles.dismiss} aria-hidden="true" tabIndex={-1} aria-label="Fechar diálogo" onClick={dismissOnBackdrop ? onDismiss : undefined} />
      {onSubmit ? <form {...contentProps} onSubmit={onSubmit}>{children}</form> : <section {...contentProps}>{children}</section>}
    </div>
  );
}
