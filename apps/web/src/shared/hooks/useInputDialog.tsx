"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
import { Field } from "@/shared/ui/Field/Field";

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
  const dialog = state ? (
    <Dialog
      open
      title={state.options.title}
      description={state.options.description}
      onClose={() => close(null)}
      onSubmit={(event) => {
        event.preventDefault();
        if (state.value.trim()) close(state.value.trim());
      }}
      actions={<>
        <Button type="button" variant="outline" onClick={() => close(null)}>Cancelar</Button>
        <Button type="submit">{state.options.confirmLabel || "Confirmar"}</Button>
      </>}
    >
      <Field
        label={state.options.label}
        type={state.options.type || "text"}
        value={state.value}
        required
        onChange={(event) => { const next = event.target.value; setState((current) => current ? { ...current, value: next } : current); }}
      />
    </Dialog>
  ) : null;
  return { prompt, dialog };
}
