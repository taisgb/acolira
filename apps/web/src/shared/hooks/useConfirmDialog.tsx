"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Dialog } from "@/shared/ui/Dialog/Dialog";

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
  const dialog = options ? (
    <Dialog
      open
      role="alertdialog"
      title={options.title}
      description={options.description}
      onClose={() => close(false)}
      actions={<>
        <Button type="button" variant="outline" onClick={() => close(false)}>
          {options.cancelLabel || "Cancelar"}
        </Button>
        <Button type="button" variant={options.destructive ? "destructive" : "default"} onClick={() => close(true)}>
          {options.confirmLabel || "Confirmar"}
        </Button>
      </>}
    />
  ) : null;
  return { confirm, dialog };
}
