"use client";

import { Moon, Sun } from "lucide-react";
import type { Appearance } from "@/shared/hooks/useAppearance";
import styles from "./AppearanceToggle.module.css";

type Props = {
  appearance: Appearance;
  onChange: (appearance: Appearance) => void;
  className?: string;
};

/** No view-transition animation while route/sidebar flicker is being stabilized. */
export function AppearanceToggle({ appearance, onChange, className = "" }: Props) {
  const dark = appearance === "dark";
  const label = dark ? "Ativar modo claro" : "Ativar modo escuro";
  return (
    <button
      type="button"
      className={`${styles.toggle} ${className}`.trim()}
      onClick={() => onChange(dark ? "light" : "dark")}
      aria-label={label}
      aria-pressed={dark}
      title={label}
    >
      {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </button>
  );
}
