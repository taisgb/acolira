"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Header.module.css";
import type { ReactNode } from "react";

export function Header({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className={withStyles(viewStyles, "page-header")}>
      <div className={withStyles(viewStyles, "page-header-copy")}>
        {eyebrow && <div className={withStyles(viewStyles, "eyebrow")}>{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className={withStyles(viewStyles, "page-header-actions")}>{action}</div>}
    </header>
  );
}
