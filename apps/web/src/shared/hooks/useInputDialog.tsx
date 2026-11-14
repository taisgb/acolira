"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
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
  const prompt = useCallback((options: InputDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      setState({ options, value: options.defaultValue || "" });
    });
  }, []);
  const close = useCallback((value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setState(null);
  }, []);
  useEffect(() => () => {
    resolver.current?.(null);
    resolver.current = null;
  }, []);
  const dialog = state ? (
    <Dialog titleId="input-dialog-title" descriptionId={state.options.description ? "input-dialog-description" : undefined} className="input-dialog" initialFocus="input" onDismiss={() => close(null)} onSubmit={(event) => {
      event.preventDefault();
      if (state.value.trim()) close(state.value.trim());
    }}>
        <h2 id="input-dialog-title">{state.options.title}</h2>
        {state.options.description && <p id="input-dialog-description">{state.options.description}</p>}
        <label>
          {state.options.label}
          <input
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
    </Dialog>
  ) : null;
  return { prompt, dialog };
}
