"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { LoginThread, type LoginThreadItem } from "./LoginThread";
import styles from "./LoginStory.module.css";

const SLIDES: readonly {
  tab: string;
  title: string;
  text: string;
  items: readonly LoginThreadItem[];
}[] = [
  {
    tab: "Para quem registra",
    title: "Pequenos registros. Novas perspectivas.",
    text: "Entre uma sessão e outra, há uma vida acontecendo. Acolha suas emoções e leve o que importa para a conversa.",
    items: [
      { title: "Registro de terça", detail: "Semana mais leve do que eu esperava." },
      { title: "Registro de quinta", detail: "Ansiosa com a reunião de sexta." },
      { title: "Compartilhado com sua psicóloga", detail: "Pronto para levar à conversa.", accent: true },
    ],
  },
  {
    tab: "Para profissionais",
    title: "A semana do seu paciente, antes da sessão.",
    text: "Acompanhe o que seus pacientes compartilham e chegue à conversa já sabendo por onde começar.",
    items: [
      { title: "Emoções mais frequentes", detail: "O que mais apareceu nos últimos 30 dias." },
      { title: "Média semanal", detail: "Quantos registros por semana." },
      { title: "Último registro", detail: "Data e hora do que foi compartilhado." },
    ],
  },
];

const INTERVAL_MS = 7000;

/** Painel do login: alterna entre quem registra e quem acompanha. Para quando a pessoa escolhe uma aba. */
export function LoginStory() {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);
  const [hold, setHold] = useState(false);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!auto || hold) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % SLIDES.length), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [auto, hold]);

  const choose = (next: number) => {
    setAuto(false);
    setIndex(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : SLIDES.length - 1)) % SLIDES.length;
    choose(next);
    tabs.current[next]?.focus();
  };

  return (
    <div
      className={`story-body ${styles.story}`}
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
    >
      <div className={styles.stage}>
        {SLIDES.map((slide, position) => (
          <div
            key={slide.tab}
            id={`${id}-panel-${position}`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${position}`}
            className={styles.slide}
            data-active={position === index}
          >
            <h1>{slide.title}</h1>
            <p>{slide.text}</p>
            <LoginThread items={slide.items} />
          </div>
        ))}
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Para quem é o Acolira">
        {SLIDES.map((slide, position) => (
          <button
            key={slide.tab}
            ref={(node) => { tabs.current[position] = node; }}
            id={`${id}-tab-${position}`}
            type="button"
            role="tab"
            aria-selected={position === index}
            aria-controls={`${id}-panel-${position}`}
            tabIndex={position === index ? 0 : -1}
            className={styles.tab}
            onClick={() => choose(position)}
            onKeyDown={onKeyDown}
          >
            {slide.tab}
          </button>
        ))}
      </div>
    </div>
  );
}
