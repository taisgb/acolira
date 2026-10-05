"use client";
import { useEffect, useRef, type ComponentProps, type FormEvent } from "react";

function clearSecrets(form: HTMLFormElement) {
  for (const input of form.querySelectorAll<HTMLInputElement>(
    'input[type="password"]',
  )) {
    input.value = "";
  }
  for (const input of form.querySelectorAll<HTMLInputElement>(
    'input[type="checkbox"]',
  )) {
    input.checked = false;
  }
}

// Passwords stay in the form DOM, never in React state or browser storage.
export function SensitiveForm({
  onSubmit,
  ...props
}: Omit<ComponentProps<"form">, "onSubmit"> & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void> | void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const pending = useRef(false);
  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    const clear = () => clearSecrets(form);
    clear();
    window.addEventListener("pagehide", clear);
    return () => {
      clear();
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  return (
    <form
      {...props}
      ref={ref}
      autoComplete="off"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending.current) return;
        const form = event.currentTarget;
        pending.current = true;
        try {
          await onSubmit(event);
        } finally {
          clearSecrets(form);
          pending.current = false;
        }
      }}
    />
  );
}
