"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { CircleHelp, KeyRound, RotateCcw, X } from "lucide-react";
import styles from "./LoginHelp.module.css";

const TOPICS = [
  { href: "/recuperar", icon: KeyRound, title: "Esqueci minha senha", detail: "Receba um link para criar outra." },
  { href: "/recuperar-conta", icon: RotateCcw, title: "Encerrou sua conta?", detail: "Recupere em até 30 dias." },
] as const;

/** Botão fixo de ajuda do login: abre uma lista curta de caminhos, sem sair da tela. */
export function LoginHelp() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.root}>
      {open && (
        <div id={panelId} className={styles.panel} role="group" aria-label="Ajuda para entrar">
          <p className={styles.title}>Precisa de ajuda?</p>
          <ul className={styles.list}>
            {TOPICS.map(({ href, icon: Icon, title, detail }) => (
              <li key={href}>
                <Link href={href} className={styles.topic} onClick={() => setOpen(false)}>
                  <span className={styles.icon} aria-hidden="true"><Icon size={18} /></span>
                  <span className={styles.text}>
                    <strong>{title}</strong>
                    <span>{detail}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className={styles.note}>Seus dados de acesso são protegidos e não devem ser compartilhados.</p>
        </div>
      )}
      <button
        ref={trigger}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={20} aria-hidden="true" /> : <CircleHelp size={20} aria-hidden="true" />}
        <span className={styles.label}>Ajuda</span>
      </button>
    </div>
  );
}
