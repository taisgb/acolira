"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./useConfirmDialog.module.css";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AlertTriangle, CircleAlert } from "lucide-react";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
import { Button } from "@/shared/ui/Button/Button";

export function ConfirmDialogHeading({ destructive = false, children }: {
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={withStyles(viewStyles, "confirm-dialog-heading" + (destructive ? " is-destructive" : ""))}>
      <span className={withStyles(viewStyles, "confirm-dialog-icon")} aria-hidden="true">
        {destructive ? <AlertTriangle size={20} /> : <CircleAlert size={20} />}
      </span>
      <div>{children}</div>
    </div>
  );
}

export function ConfirmDialogActions({ children }: { children: ReactNode }) {
  return <div className={withStyles(viewStyles, "confirm-dialog-actions")}>{children}</div>;
}

export function ConfirmDialogButton({
  destructive = false,
  className = "",
  ...props
}: ComponentProps<typeof Button> & { destructive?: boolean }) {
  return (
    <Button
      {...props}
      className={withStyles(viewStyles, (destructive ? "button-destructive " : "") + className)}
    />
  );
}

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
  const confirm = useCallback((next: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current?.(false);
      resolver.current = resolve;
      setOptions(next);
    });
  }, []);
  const close = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);
  useEffect(() => () => {
    resolver.current?.(false);
    resolver.current = null;
  }, []);
  const dialog = options ? (
    <Dialog alert titleId="confirm-dialog-title" descriptionId="confirm-dialog-description" initialFocus=".confirm-dialog-actions button" onDismiss={() => close(false)}>
        <ConfirmDialogHeading destructive={options.destructive}>
          <h2 id="confirm-dialog-title">{options.title}</h2>
          <p id="confirm-dialog-description">{options.description}</p>
        </ConfirmDialogHeading>
        <ConfirmDialogActions>
          <Button type="button" variant="outline" onClick={() => close(false)}>
            {options.cancelLabel || "Cancelar"}
          </Button>
          <ConfirmDialogButton
            type="button"
            destructive={options.destructive}
            onClick={() => close(true)}
          >
            {options.confirmLabel || "Confirmar"}
          </ConfirmDialogButton>
        </ConfirmDialogActions>
    </Dialog>
  ) : null;
  return { confirm, dialog };
}
