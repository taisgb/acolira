"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";

export type InputDialogOptions = {
  title: string;
  description?: string;
  label: string;
  confirmLabel?: string;
  type?: "text" | "date";
  defaultValue?: string;
};
export function useInputDialog() {
  const [state, setState] = useState<{ options: InputDialogOptions; value: string } | null>(null);
  const resolver = useRef<((value: string | null) => void) | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const prompt = useCallback((options: InputDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setState({ options, value: options.defaultValue || "" });
    });
  }, []);
  const close = useCallback((value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setState(null);
    requestAnimationFrame(() => previousFocus.current?.focus());
  }, []);
  useEffect(() => {
    if (!state) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [state]);
  useEffect(() => () => {
    resolver.current?.(null);
    resolver.current = null;
  }, []);
  const activeInputOptions = state?.options;
  useEffect(() => {
    if (activeInputOptions) inputRef.current?.focus();
  }, [activeInputOptions]);
  const dialog = state ? (
    <div className="dialog-backdrop" role="presentation" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(null); return; }
      if (event.key !== "Tab") return;
      const focusable = Array.from(formRef.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((item) => !item.hasAttribute("disabled"));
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
        onClick={() => close(null)}
        style={{ position: "absolute", inset: 0, zIndex: 0, border: 0, padding: 0, background: "transparent", cursor: "default" }}
      />
      <form
        ref={formRef}
        style={{ position: "relative", zIndex: 1 }}
        className="confirm-dialog input-dialog"
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="input-dialog-title"
        aria-describedby={state.options.description ? "input-dialog-description" : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          if (state.value.trim()) close(state.value.trim());
        }}
      >
        <h2 id="input-dialog-title">{state.options.title}</h2>
        {state.options.description && <p id="input-dialog-description">{state.options.description}</p>}
        <label>
          {state.options.label}
          <input
            ref={inputRef}
            type={state.options.type || "text"}
            value={state.value}
            required
            onChange={(event) => setState((current) => current ? { ...current, value: event.target.value } : current)}
          />
        </label>
        <div className="confirm-dialog-actions">
          <Button type="button" variant="outline" onClick={() => close(null)}>Cancelar</Button>
          <Button type="submit">{state.options.confirmLabel || "Confirmar"}</Button>
        </div>
      </form>
    </div>
  ) : null;
  return { prompt, dialog };
}
