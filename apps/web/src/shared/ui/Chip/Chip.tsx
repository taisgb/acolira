import type { ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";
import styles from "./Chip.module.css";

/** Opção selecionável (emoções, filtros). O estado vai em aria-pressed; o texto não depende só de cor. */
export function Chip({
  selected = false,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(styles.chip, selected && styles.selected, className)}
      {...props}
    >
      {selected ? <span aria-hidden="true">✓ </span> : null}
      {children}
    </button>
  );
}
