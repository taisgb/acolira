"use client";
import type { ReactNode } from "react";

type Tone = "info" | "success" | "warning" | "error";

/** `error` segue valendo por compatibilidade; `tone` cobre os demais estados. */
export function Message({
  children,
  error = false,
  tone,
}: {
  children: ReactNode;
  error?: boolean;
  tone?: Tone;
}) {
  const resolved: Tone = tone ?? (error ? "error" : "info");
  const urgent = resolved === "error";
  return (
    <div
      className={resolved === "info" ? "notice" : `notice ${resolved}`}
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
    >
      {children}
    </div>
  );
}
