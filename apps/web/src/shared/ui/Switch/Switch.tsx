"use client";
import { useId, type ReactNode } from "react";
import styles from "./Switch.module.css";

/** Interruptor com rótulo e ajuda opcional. Usa role="switch" sobre input nativo. */
export function Switch({
  checked,
  onChange,
  label,
  help,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  help?: ReactNode;
  disabled?: boolean;
}) {
  const helpId = useId();
  return (
    <label className={styles.row}>
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        {help ? <span id={helpId} className={styles.help}>{help}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        className={styles.input}
        checked={checked}
        disabled={disabled}
        aria-describedby={help ? helpId : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={styles.track} aria-hidden="true"><span className={styles.thumb} /></span>
    </label>
  );
}
