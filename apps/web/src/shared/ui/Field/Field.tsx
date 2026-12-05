import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import styles from "./Field.module.css";

type Common = { label: string; hint?: ReactNode; error?: string };

function useIds() {
  const id = useId();
  return { id, hintId: `${id}-hint`, errorId: `${id}-error` };
}

function Wrap({ label, hint, error, id, hintId, errorId, children }: Common & ReturnType<typeof useIds> & { children: ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      {children}
      {hint && !error ? <span id={hintId} className={styles.hint}>{hint}</span> : null}
      {error ? <span id={errorId} className={styles.error} role="alert">{error}</span> : null}
    </div>
  );
}

const describedBy = (ids: ReturnType<typeof useIds>, p: Common) =>
  p.error ? ids.errorId : p.hint ? ids.hintId : undefined;

/** Campo de texto com rótulo visível, ajuda e erro junto ao campo. */
export function Field({ label, hint, error, className, ...props }: Common & ComponentProps<"input">) {
  const ids = useIds();
  return (
    <Wrap label={label} hint={hint} error={error} {...ids}>
      <input id={ids.id} className={cn(styles.control, error && styles.invalid, className)} aria-invalid={error ? true : undefined} aria-describedby={describedBy(ids, { label, hint, error })} {...props} />
    </Wrap>
  );
}

export function TextareaField({ label, hint, error, className, ...props }: Common & ComponentProps<"textarea">) {
  const ids = useIds();
  return (
    <Wrap label={label} hint={hint} error={error} {...ids}>
      <textarea id={ids.id} className={cn(styles.control, styles.area, error && styles.invalid, className)} aria-invalid={error ? true : undefined} aria-describedby={describedBy(ids, { label, hint, error })} {...props} />
    </Wrap>
  );
}
