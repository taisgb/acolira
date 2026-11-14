"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Message.module.css";
import type { ReactNode } from "react";

export function Message({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={withStyles(viewStyles, error ? "notice error" : "notice")}
      role={error ? "alert" : "status"}
      aria-live={error ? "assertive" : "polite"}
    >
      {children}
    </div>
  );
}
