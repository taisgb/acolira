"use client";
import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import styles from "./Dialog.module.css";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Botões do rodapé, alinhados à direita. */
  actions?: ReactNode;
  /** "alertdialog" para confirmações que exigem resposta. */
  role?: "dialog" | "alertdialog";
  /** Quando informado, o conteúdo vira um formulário e o botão submit das ações o envia. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  /** Foco inicial no título, para diálogos longos em que o primeiro controle não deve parecer escolhido. */
  focusTitle?: boolean;
};

/** Modal acessível sobre <dialog> nativo: foco preso, Esc fecha, foco volta ao gatilho. */
export function Dialog({ open, onClose, title, description, children, actions, role, onSubmit, focusTitle }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      if (focusTitle) el.querySelector<HTMLElement>("h2")?.focus();
    }
    if (!open && el.open) el.close();
  }, [open, focusTitle]);

  const content = (
    <>
        <h2 id={titleId} className={styles.title} tabIndex={focusTitle ? -1 : undefined}>{title}</h2>
        {description ? <p id={descId} className={styles.description}>{description}</p> : null}
        {children ? <div className={styles.body}>{children}</div> : null}
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </>
  );
  return (
    // Clique no fundo é atalho de mouse; o equivalente por teclado é Esc, tratado nativamente.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events
    <dialog
      ref={ref}
      role={role}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? (
        (onSubmit
          ? <form className={styles.panel} onSubmit={onSubmit}>{content}</form>
          : <div className={styles.panel}>{content}</div>)
      ) : null}
    </dialog>
  );
}
