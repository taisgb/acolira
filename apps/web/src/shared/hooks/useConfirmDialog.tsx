"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CircleAlert } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";

export type ConfirmDialogOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmDialogOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const confirm = useCallback((next: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current?.(false);
      resolver.current = resolve;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOptions(next);
    });
  }, []);
  const close = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
    requestAnimationFrame(() => previousFocus.current?.focus());
  }, []);
  useEffect(() => {
    if (!options) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [options]);
  useEffect(() => () => {
    resolver.current?.(false);
    resolver.current = null;
  }, []);
  useEffect(() => {
    if (!options) return;
    dialogRef.current?.querySelector<HTMLButtonElement>(".confirm-dialog-actions button")?.focus();
  }, [options]);
  const dialog = options ? (
    <div className="dialog-backdrop" role="presentation" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(false); return; }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((item) => !item.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Fechar diálogo"
        onClick={() => close(false)}
        style={{ position: "absolute", inset: 0, zIndex: 0, border: 0, padding: 0, background: "transparent", cursor: "default" }}
      />
      <section
        ref={dialogRef}
        style={{ position: "relative", zIndex: 1 }}
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
      >
        <div className={`confirm-dialog-heading ${options.destructive ? "is-destructive" : ""}`}>
          <span className="confirm-dialog-icon" aria-hidden="true">
            {options.destructive ? <AlertTriangle size={20} /> : <CircleAlert size={20} />}
          </span>
          <div>
            <h2 id="confirm-dialog-title">{options.title}</h2>
            <p id="confirm-dialog-description">{options.description}</p>
          </div>
        </div>
        <div className="confirm-dialog-actions">
          <Button type="button" variant="outline" onClick={() => close(false)}>
            {options.cancelLabel || "Cancelar"}
          </Button>
          <Button
            type="button"
            className={options.destructive ? "button-destructive" : ""}
            onClick={() => close(true)}
          >
            {options.confirmLabel || "Confirmar"}
          </Button>
        </div>
      </section>
    </div>
  ) : null;
  return { confirm, dialog };
}
